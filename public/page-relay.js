// MyIDM: content script next to page-hook.js, passes its messages to the background. The page can send such messages
// too, so everything in them is untrusted; the background only uses them as text of a playlist of this tab.
window.addEventListener("message", event => {
    if (event.source !== window) return
    const data = event.data && event.data.__abdmPlaylist
    if (!data || typeof data.url !== "string" || typeof data.text !== "string") return
    if (data.url.length > 8192 || data.text.length > 2 * 1024 * 1024) return
    try {
        chrome.runtime.sendMessage({abdmPlaylist: {url: data.url, text: data.text}}).catch(() => {})
    } catch (e) {
        // the extension was reloaded
    }
})
