
export interface DownloadRequestItem {
    link: string
    downloadPage: string | null
    headers: DownloadRequestHeaders | null
    description: string | null,
    suggestedName: string | null,
    type: "hls" | "http"
    // MyIDM: chosen variant when link is a HLS master playlist
    selectedVariant?: string | null
}
export type DownloadRequestHeaders = Record<string, string>
