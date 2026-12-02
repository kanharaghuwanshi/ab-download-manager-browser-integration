import {isChrome} from "~/utils/ExtensionInfo";

export type CapturedPlaylist = {
    url: string,
    text: string,
    // address of the frame that loaded it
    pageUrl: string,
}

/**
 * MyIDM: registers page-hook.js (in the page's own world) and page-relay.js. They are plain files in public/ because
 * they have to run before the page's scripts; the content scripts of the build are loaded later by a loader.
 * Firefox (MV2) has no scripting.registerContentScripts with a world, it works without the hook.
 */
export async function registerPageHook() {
    if (!isChrome() || !chrome.scripting?.registerContentScripts) {
        return
    }
    const common = {matches: ["*://*/*"], runAt: "document_start" as const, allFrames: true, matchOriginAsFallback: true}
    const scripts: chrome.scripting.RegisteredContentScript[] = [
        {...common, id: "abdm-page-relay", js: ["page-relay.js"]},
        {...common, id: "abdm-page-hook", js: ["page-hook.js"], world: "MAIN" as chrome.scripting.ExecutionWorld},
    ]
    try {
        const old = await chrome.scripting.getRegisteredContentScripts({ids: scripts.map(s => s.id)})
        if (old.length > 0) {
            await chrome.scripting.unregisterContentScripts({ids: old.map(s => s.id)})
        }
        await chrome.scripting.registerContentScripts(scripts)
    } catch (e) {
        console.log("can't register the page hook", e)
    }
}

export function onPlaylistCaptured(listener: (tabId: number, playlist: CapturedPlaylist) => void) {
    chrome.runtime.onMessage.addListener((message, sender) => {
        const playlist = message?.abdmPlaylist
        const tabId = sender.tab?.id
        if (!playlist || tabId === undefined || sender.id !== chrome.runtime.id) {
            return
        }
        if (typeof playlist.url !== "string" || typeof playlist.text !== "string") {
            return
        }
        // a frame without an address of its own (about:blank, srcdoc) belongs to the tab's page
        const frameUrl = sender.url?.startsWith("http") ? sender.url : sender.tab?.url
        if (frameUrl?.startsWith("http")) {
            listener(tabId, {url: playlist.url, text: playlist.text, pageUrl: frameUrl})
        }
    })
}
