import browser from "webextension-polyfill";
import {InterceptedMediaResult, InterceptedMediaType} from "~/linkgrabber/LinkGrabberResponse";
import {inRange} from "~/utils/NumberUtils";
import {run} from "~/utils/ScopeFunctions";
import {MasterPlaylist, MediaPlaylist, Resolution} from "hls-parser/types";
import * as HLSUtils from "~/media/HLSUtils";
import * as DashUtils from "~/media/DashUtils";
import {CapturedPlaylist} from "~/media/PageHook";
import {getHeadersForUrl} from "~/background/actions";
import {isChrome} from "~/utils/ExtensionInfo";
import * as MultiMediaUtils from "~/media/MultiMediaUtils"
import _ from "lodash";
import HLS from "hls-parser"
import {getContentDisposition, getContentLength, getContentType} from "~/utils/HeaderUtils";
import {getFileExtension, getFileFromUrl, getFileNameWithoutExtension} from "~/utils/URLUtils";
import {getFileNameFromHeader} from "~/utils/ExtractFileNameFromHeader";
import {MAX_HLS_PLAYLIST_SIZE} from "~/media/HLSUtils";

type MediaLinkToProcess = {
    pageIndex: number, // if this is not the same as current page index then we don't process it
    link: string,
    requestHeaders?: Record<string, string>,
    resolution?: Resolution,
    framerate?: number,
    bandwidth?: number,
    name?: string,
    fileExtension?: string,
    type?: InterceptedMediaType,
    isEncrypted?: boolean,
    duration?: number,
    size?: number,
    // MyIDM: what the app calls this choice of [masterUrl], when it is not simply the link
    selectedVariant?: string,
    // MyIDM: the master playlist this variant was listed in; the app gets the master and the chosen variant,
    // so that a separate audio track is downloaded too
    masterUrl?: string,
    // MyIDM: an audio rendition of a master playlist, it is part of every variant
    isRendition?: boolean,
    isProcessed: boolean, // when it is processed
    isParsed?: boolean, // MyIDM: the text of the playlist was understood
}

export interface OnMedialListUpdated {
    onListUpdated(list: DownloadableMedia[]): void;
}

function applyHeadersToProcessingItem(mediaToProcess: MediaLinkToProcess, requestHeaders: Headers) {
    const headersRecord: Record<string, string> = {}
    requestHeaders.forEach((value, key) => {
        headersRecord[key] = value
    })
    mediaToProcess.requestHeaders = headersRecord
    return headersRecord
}

export class MediaOnTab {
    private currentMediaToProcess: Record<string, MediaLinkToProcess> = {}
    private isClosed = false
    private pageIndex = 0

    public constructor(
        public tabId: number,
        private onMediaListUpdated: OnMedialListUpdated
    ) {
    }

    close(): void {
        this.reset()
        this.isClosed = true;
    }

    private isCanceled(
        mediaLinkToProcess: MediaLinkToProcess,
    ) {
        if (this.isClosed) {
            return true
        }
        return this.pageIndex !== mediaLinkToProcess.pageIndex;
    }

    reset() {
        this.pageIndex++
        this.currentMediaToProcess = {}
        this.capturedTexts = {}
    }

    getOrCreateProcessingMedia(uri: string) {
        const current = this.currentMediaToProcess[uri]
        if (typeof current === "object") {
            return current;
        }

        const newObject: MediaLinkToProcess = {
            link: uri,
            pageIndex: this.pageIndex,
            isProcessed: false,
        };
        this.currentMediaToProcess[uri] = newObject;
        return newObject
    }

    async process(
        mediaResult: InterceptedMediaResult
    ) {
        if (this.isAlreadyProcessed(mediaResult.url)) {
            return
        }

        switch (mediaResult.mediaType) {
            case "hls":
                await this.processHLS(
                    mediaResult.url,
                    mediaResult.requestHeaders
                )
                break
            case "http":
                await this.processHttp(
                    mediaResult.url,
                    mediaResult.requestHeaders,
                    mediaResult.responseHeaders,
                )
                break;
        }
    }

    private async processHttp(
        url: string, requestHeaders: Headers, responseHeaders: Headers,
    ) {
        const mediaToProcess = this.getOrCreateProcessingMedia(url);
        if (mediaToProcess.isProcessed) {
            return
        }
        mediaToProcess.isProcessed = true;
        mediaToProcess.type = "http"
        applyHeadersToProcessingItem(mediaToProcess, requestHeaders)
        let filenameWithExtension: string | null = null;
        let extension: string | null = null;
        const contentDisposition = getContentDisposition(responseHeaders);
        if (contentDisposition) {
            filenameWithExtension = getFileNameFromHeader(contentDisposition)
        }
        if (!filenameWithExtension) {
            filenameWithExtension = getFileFromUrl(url)
        }
        if (filenameWithExtension) {
            extension = getFileExtension(filenameWithExtension)
        }
        if (!extension) {
            const contentType = getContentType(responseHeaders)
            if (contentType) {
                extension = MultiMediaUtils.getExtensionFromContentType(contentType)
            }
        }
        if (!extension) {
            // no extension ignore it
            return
        }
        mediaToProcess.fileExtension = extension
        if (filenameWithExtension) {
            mediaToProcess.name = getFileNameWithoutExtension(filenameWithExtension)
        }
        mediaToProcess.size = getContentLength(responseHeaders) ?? undefined
        this.onMediaProcessed(mediaToProcess)
    }

    // MyIDM: HLS and DASH. The text is what the page's player got, if the page hook saw it; else it is loaded again.
    private async processHLS(url: string, requestHeaders: Headers) {
        const mediaToProcess = this.getOrCreateProcessingMedia(url);
        if (mediaToProcess.isProcessed) {
            return
        }
        mediaToProcess.isProcessed = true // even if it fails!
        applyHeadersToProcessingItem(mediaToProcess, requestHeaders)
        if (mediaToProcess.isRendition) {
            return
        }
        const content = await this.waitForCapturedText(mediaToProcess) ?? await fetchHSLText(new Request(url, {
            headers: requestHeaders
        }))
        if (content == null || this.isCanceled(mediaToProcess)) {
            return
        }
        this.processPlaylistText(mediaToProcess, content)
    }

    private processPlaylistText(mediaToProcess: MediaLinkToProcess, content: string) {
        if (mediaToProcess.isParsed) {
            return
        }
        if (DashUtils.isDashText(content)) {
            this.processDash(mediaToProcess, content)
            return
        }
        const playlist = this.parseHLS(content)
        if (playlist == null) {
            return
        }
        mediaToProcess.isParsed = true
        if (playlist.isMasterPlaylist) {
            this.processMaster(mediaToProcess, playlist)
        } else {
            this.processMediaPlaylist(mediaToProcess, playlist)
        }
    }

    private processMaster(master: MediaLinkToProcess, playlist: MasterPlaylist) {
        const playListEncrypted = HLSUtils.isPlayListEncrypted(playlist);
        const absolute = (uri: string) => resolveUrl(uri, master.link)
        // MyIDM: I-frame playlists are thumbnails for seeking, not videos
        const variants = playlist.variants.filter(variant => !variant.isIFrameOnly)
        const medias = variants.map(variant => {
            // the same key processHLS() uses when the player loads it
            const media = this.getOrCreateProcessingMedia(absolute(variant.uri));
            media.masterUrl = master.link
            for (const audio of [...variant.audio, ...variant.subtitles]) {
                if (audio.uri) {
                    this.getOrCreateProcessingMedia(absolute(audio.uri)).isRendition = true
                }
            }
            media.type = "hls"
            // the app puts .ts and fMP4 segments into an mp4 file
            media.fileExtension = "mp4"
            media.bandwidth = variant.bandwidth
            media.resolution = variant.resolution
            media.framerate = variant.frameRate
            media.isEncrypted = media.isEncrypted || playListEncrypted
            media.requestHeaders = media.requestHeaders ?? master.requestHeaders
            return media
        })
        master.type = undefined
        void this.onMediaProcessed(master)
        // Variants are not loaded here: the links of some sites work only once, and the player needs them. The player
        // loads at least one itself, that tells the length and whether it is encrypted. If we did not see that, load one.
        setTimeout(() => {
            const first = medias[0]
            if (first && !playListEncrypted && !this.isCanceled(first) && medias.every(media => !media.isProcessed && !media.isParsed)) {
                void this.processHLS(first.link, new Headers(master.requestHeaders))
            }
        }, 4000)
    }

    private processMediaPlaylist(media: MediaLinkToProcess, playlist: MediaPlaylist) {
        if (playlist.segments.length == 0) {
            return // empty list?
        }
        media.fileExtension = "mp4"
        media.type = "hls"
        const duration = _.sumBy(
            playlist.segments, value => value.duration
        )
        const encrypted = HLSUtils.isMediaPlayListEncrypted(playlist)
        // the other qualities of the same video have the same length and protection
        const same = media.masterUrl
            ? Object.values(this.currentMediaToProcess).filter(other => other.masterUrl === media.masterUrl)
            : [media]
        for (const item of same) {
            item.duration = item.duration ?? duration
            item.isEncrypted = item.isEncrypted || encrypted
        }
        void this.onMediaProcessed(media)
    }

    private processDash(manifest: MediaLinkToProcess, content: string) {
        manifest.isParsed = true
        const info = DashUtils.parseDash(content)
        if (info == null) {
            return
        }
        for (const quality of info.qualities) {
            const media = this.getOrCreateProcessingMedia(manifest.link + "#" + quality.variant)
            media.isProcessed = true
            media.type = "hls" // the app has one downloader for both
            media.fileExtension = "mp4"
            media.masterUrl = manifest.link
            media.selectedVariant = quality.variant
            media.bandwidth = quality.bandwidth
            media.resolution = quality.height ? {width: quality.width ?? 0, height: quality.height} : undefined
            media.framerate = quality.frameRate
            media.duration = info.duration
            media.requestHeaders = manifest.requestHeaders
        }
        void this.onMediaProcessed(manifest)
    }

    // ---- playlists captured by the page hook

    private capturedTexts: Record<string, string> = {}

    private async waitForCapturedText(media: MediaLinkToProcess): Promise<string | null> {
        if (!isPageHookAvailable()) {
            return null
        }
        for (let i = 0; i < 15; i++) {
            const text = this.capturedTexts[media.link]
            if (text !== undefined || this.isCanceled(media)) {
                return text ?? null
            }
            await new Promise(resolve => setTimeout(resolve, 100))
        }
        return null
    }

    async processCaptured(playlist: CapturedPlaylist) {
        const pageIndex = this.pageIndex
        const key = capturedKey(playlist.url, playlist.pageUrl)
        // playlists made by the page (blob:) can list other ones; the app looks them up by the same key
        const text = playlist.text.replace(/blob:[^\s"']+/g, url => capturedKey(url, playlist.pageUrl))
        const size = _.sumBy(Object.values(this.capturedTexts), it => it.length)
        const count = Object.keys(this.capturedTexts).length
        if (!(key in this.capturedTexts) && (count >= MAX_CAPTURED_COUNT || size + text.length > MAX_CAPTURED_SIZE)) {
            return
        }
        this.capturedTexts[key] = text
        if (!playlist.url.startsWith("blob:")) {
            // the request itself is usually seen too, with the headers that were really sent
            await new Promise(resolve => setTimeout(resolve, 1000))
        }
        if (this.pageIndex !== pageIndex || this.isClosed) {
            return
        }
        const media = this.getOrCreateProcessingMedia(key)
        if (media.isParsed || media.isRendition) {
            return
        }
        media.isProcessed = true
        if (!media.requestHeaders) {
            const headers = await getHeadersForUrl(key) ?? {}
            media.requestHeaders = {..._.omit(headers, "Host"), "Referer": playlist.pageUrl}
        }
        if (this.pageIndex === pageIndex) {
            this.processPlaylistText(media, text)
        }
    }

    /** everything the browser has loaded for this download, see DownloadRequestItem.playlists */
    playlistsFor(link: string, selectedVariant: string | null | undefined): Record<string, string> | null {
        const result: Record<string, string> = {}
        let size = 0
        const add = (url: string) => {
            const length = this.capturedTexts[url]?.length
            if (length !== undefined && size + length <= MAX_PLAYLISTS_PER_DOWNLOAD) {
                size += length
                result[url] = this.capturedTexts[url]
            }
        }
        add(link)
        if (selectedVariant) {
            add(selectedVariant)
            for (const media of Object.values(this.currentMediaToProcess)) {
                if (media.isRendition) {
                    add(media.link)
                }
            }
        }
        return _.isEmpty(result) ? null : result
    }

    parseHLS(
        hlsContent: string,
    ) {
        return run(() => {
            try {
                return HLS.parse(hlsContent)
            } catch (e) {
                return null
            }
        })
    }

    private isAlreadyProcessed(link: string) {
        return this.currentMediaToProcess[link]?.isProcessed ?? false
    }

    async getTab() {
        try {
            return (await browser.tabs.get(this.tabId))
        } catch (e) {
            return null
        }
    }

    private async onMediaProcessed(
        media: MediaLinkToProcess
    ) {
        if (this.isCanceled(media)) {
            return
        }
        await this.reloadList()
    }

    private async reloadList() {
        const tab = await this.getTab()
        if (!tab) {
            return
        }
        const tabTitle = tab.title
        const tabUrl = tab.url
        if (!tabTitle || !tabUrl) {
            return
            // tab title is not defined
        }

        const downloadableMediaList = _
            .entries(this.currentMediaToProcess)
            .map(([_, value]) => {
                return createDownloadableMedia(
                    value,
                    {
                        pageTitle: tabTitle,
                        pageUrlHash: shortSafeHash(tabUrl, 6),
                    });
            })
            .filter(i => i != null)
        this.onMediaListUpdated.onListUpdated(downloadableMediaList)
    }


}

export type DownloadableMedia = {
    type: InterceptedMediaType,
    uri: string,
    selectedVariant?: string,
    requestHeaders?: Record<string, string>,
    displayName?: string
    suggestedFullName?: string,
    duration?: string,
    bandwidth?: string,
    resolution?: string,
    extension?: string,
    size?: string,
}

function createBandwidthString(bandwidth: number) {
    const kbps = Math.round(bandwidth / 1000); // 500 kbps
    return `${kbps}kbps`
}

function createSizeString(size: number): string {
    if (size < 1024) return `${size} B`;
    const units = ["KB", "MB", "GB", "TB"];
    let unitIndex = -1;
    do {
        size /= 1024;
        unitIndex++;
    } while (size >= 1024 && unitIndex < units.length - 1);
    return `${size.toFixed(2)} ${units[unitIndex]}`;
}

function createDownloadableMedia(
    mediaLinkToProcess: MediaLinkToProcess,
    pageInfo: {
        pageTitle: string
        pageUrlHash: string
    },
): DownloadableMedia | null {
    if (!mediaLinkToProcess.type) {
        // console.log("media doesn't have type", {mediaLinkToProcess})
        return null
    }
    if (mediaLinkToProcess.isEncrypted) {
        // console.log("media is encrypted", {mediaLinkToProcess})
        return null
    }
    if (mediaLinkToProcess.isRendition) {
        return null
    }
    if (!mediaLinkToProcess.fileExtension) {
        // console.log("media has no file extension", {mediaLinkToProcess})
        return null
    }

    const mediaProps = []
    let name: string
    if (mediaLinkToProcess.name) {
        name = mediaLinkToProcess.name
        mediaProps.push(name)
    } else {
        name = pageInfo.pageTitle
        mediaProps.push(pageInfo.pageTitle)
        mediaProps.push(pageInfo.pageUrlHash)
    }

    let resolutionString: string | undefined
    if (mediaLinkToProcess.resolution) {
        resolutionString = createResolutionString(mediaLinkToProcess.resolution);
        mediaProps.push(
            resolutionString
        )
    }
    if (mediaLinkToProcess.framerate) {
        mediaProps.push(
            `${mediaLinkToProcess.framerate}fps`
        )
    }

    let durationString: string | undefined = undefined
    if (typeof mediaLinkToProcess.duration == "number") {
        durationString = createDurationString(mediaLinkToProcess.duration)
    }
    let bandwidthString: string | undefined = undefined
    if (typeof mediaLinkToProcess.bandwidth == "number") {
        bandwidthString = createBandwidthString(mediaLinkToProcess.bandwidth)
    }
    let sizeString: string | undefined = undefined
    if (typeof mediaLinkToProcess.size == "number") {
        sizeString = createSizeString(mediaLinkToProcess.size)
    }
    return {
        uri: mediaLinkToProcess.masterUrl ?? mediaLinkToProcess.link,
        selectedVariant: mediaLinkToProcess.masterUrl
            ? mediaLinkToProcess.selectedVariant ?? mediaLinkToProcess.link
            : undefined,
        requestHeaders: mediaLinkToProcess.requestHeaders,
        displayName: name,
        suggestedFullName: mediaProps.join("-") + "." + mediaLinkToProcess.fileExtension,
        type: mediaLinkToProcess.type,
        duration: durationString,
        extension: mediaLinkToProcess.fileExtension,
        size: sizeString,
        resolution: resolutionString,
        bandwidth: bandwidthString,
    }
}

function createResolutionString(resolution: Resolution) {
    return `${resolution.height}p`
}


function createDurationString(duration: number) {
    const seconds = Math.floor(duration % 60)
    const minutes = Math.floor((duration / 60) % 60)
    const hours = Math.floor(duration / 3600)
    const m = minutes.toString().padStart(2, "0");
    const s = seconds.toString().padStart(2, "0");
    if (hours == 0) {
        return `${m}:${s}`
    } else {
        const h = hours.toString().padStart(2, "0");
        return `${h}:${m}:${s}`
    }
}


async function fetchHSLText(
    request: Request
) {
    const acceptedContentTypes = HLSUtils.HLS_CONTENT_TYPES
    const maxHLSPlaylistSize = HLSUtils.MAX_HLS_PLAYLIST_SIZE

    const response = await run(async () => {
        try {
            // cookies of the site: many playlists need them
            return await fetch(request, {credentials: "include"});
        } catch (e) {
            return null
        }
    })
    if (!response) {
        return null
    }
    if (!inRange(response.status, 200, 299)) {
        return null;
    }
    const contentType = response
        .headers
        .get("Content-Type")
        ?.toLowerCase()
    if (!contentType) {
        return null
    }
    const contentTypeMatch = acceptedContentTypes.some(
        item => contentType.startsWith(item)
    )
    const length = getContentLength(response.headers)
    let largeOrUnknownSize = true
    if (length !== null && length < maxHLSPlaylistSize) {
        largeOrUnknownSize = false
    }
    // some servers don't send proper content-type (@see HLSUtils.HLS_CONTENT_TYPES)
    // however we parse the data as the request contains m3u8 in its url (we've already filtered the requests that matching m3u8 in [browder.webRequest])
    // which probably contains playlist
    // we first check content type if its valid we don't care about the size
    // if the content type is not available we only proceed
    // if the content-length exists and is smaller than max allowed size
    if (contentTypeMatch || !largeOrUnknownSize) {
        return await response.text();
    }
    return null
}


function resolveUrl(url: string, base: string) {
    try {
        return new URL(url, base).href
    } catch (e) {
        return url
    }
}

const MAX_CAPTURED_COUNT = 40
// native messages are limited to 4 MB, and the text is escaped twice in them
const MAX_PLAYLISTS_PER_DOWNLOAD = 2 * 1024 * 1024
const MAX_CAPTURED_SIZE = 8 * 1024 * 1024

function isPageHookAvailable() {
    return isChrome()
}

/** the app needs a http link; a playlist made by the page (blob:) gets one on that page */
function capturedKey(url: string, pageUrl: string) {
    if (!url.startsWith("blob:")) {
        return url
    }
    return pageUrl.split("#")[0] + "#abdm-" + shortSafeHash(url, 12)
}

/**
 * Generates a short unique string based on a URL.
 * This helps when a user downloads multiple videos from the same website,
 * as the default file names might be identical. The generated string
 * serves as a postfix to differentiate the files.
 */
function shortSafeHash(url: string, length = 6): string {
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
        // mix character codes with a prime to reduce collisions
        hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
    }
    let str = '';
    for (let i = 0; i < length; i++) {
        str = String.fromCharCode(97 + (hash % 26)) + str;
        hash = Math.floor(hash / 26);
    }
    return str;
}