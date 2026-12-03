// MyIDM: give a page to the app, which downloads its video with yt-dlp
import browser from "webextension-polyfill";
import {addDownload} from "~/background/actions";

export function isWebPage(link: string | null | undefined): link is string {
    return !!link && /^https?:\/\//i.test(link)
}

/**
 * Only the link is sent. Cookies of the page stay in the browser: yt-dlp talks to many hosts of a site, and a login has
 * no place in a saved download.
 */
export async function downloadWithYtDlp(link: string | null | undefined, downloadPage: string | null = null) {
    if (!isWebPage(link)) {
        return false
    }
    return await addDownload([{
        link: link,
        downloadPage: downloadPage,
        headers: null,
        description: null,
        suggestedName: null,
        type: "ytdlp",
    }])
}

export async function downloadActivePageWithYtDlp() {
    const tabs = await browser.tabs.query({active: true, lastFocusedWindow: true})
    const link = tabs[0]?.url
    return await downloadWithYtDlp(link, link ?? null)
}
