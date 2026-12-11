import _ from "lodash"

export interface DownloadRequestOptions {
    silentAdd: boolean
    silentStart: boolean
    // MyIDM: the user clicked a download button the extension put on the page (D-040)
    fromPageButton?: boolean
}

export const defaultDownloadRequestOptions: DownloadRequestOptions = {
    silentAdd: false,
    silentStart: false,
}

export function isDownloadRequestOptionsNecessary(options: DownloadRequestOptions) {
    return !_.isEqual(options, defaultDownloadRequestOptions)
}


