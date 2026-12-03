
export interface DownloadRequestItem {
    link: string
    downloadPage: string | null
    headers: DownloadRequestHeaders | null
    description: string | null,
    suggestedName: string | null,
    // MyIDM: "ytdlp" = a page whose video is downloaded by yt-dlp
    type: "hls" | "http" | "ytdlp"
    // MyIDM: chosen variant when link is a HLS master playlist or a DASH manifest
    selectedVariant?: string | null
    // MyIDM: link -> text of playlists the page has loaded, for links that work only once
    playlists?: Record<string, string> | null
}
export type DownloadRequestHeaders = Record<string, string>
