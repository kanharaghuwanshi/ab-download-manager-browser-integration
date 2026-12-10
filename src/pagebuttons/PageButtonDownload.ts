// MyIDM (D-040): background side of the download buttons on page items
import {DownloadRequestItem} from "~/interfaces/DownloadRequestItem";
import {addDownload, getHeadersForUrl} from "~/background/actions";
import {getLatestConfig} from "~/configs/Config";

/**
 * Hands one item from a page button to the app. The app decides whether its Add Download window is shown
 * (its "page buttons" option, which the window itself offers to change).
 */
export async function downloadFromPageButton(item: DownloadRequestItem) {
    if (!item || !/^https?:\/\//i.test(item.link)) {
        return false
    }
    let headers: DownloadRequestItem["headers"] = null
    // yt-dlp gets only the link (see YtDlp.ts); a direct file gets the cookies like any other caught link
    if (item.type === "http" && getLatestConfig().sendHeaders) {
        headers = await getHeadersForUrl(item.link)
    }
    return await addDownload([{...item, headers}], {fromPageButton: true})
}
