import {Key, MasterPlaylist, MediaPlaylist} from "hls-parser/types";
import HLS from "hls-parser";

export function parseHLSSilently() {
    HLS.setOptions({
        silent: true,
    })
}

// MyIDM: plain AES-128 with a key from the server is supported by the app, everything else is DRM
function isDrmKey(key: Key) {
    if (!key.method || key.method === "NONE") {
        return false
    }
    return key.method !== "AES-128" || (!!key.format && key.format !== "identity")
}

export function isPlayListEncrypted(playlist: MasterPlaylist) {
    return playlist
        .sessionKeyList
        .some(isDrmKey);
}

export function isMediaPlayListEncrypted(playlist: MediaPlaylist) {
    return playlist.segments.some(
        segment => segment.key && isDrmKey(segment.key)
    );
}

export const HLS_CONTENT_TYPES = [
    "application/x-mpegurl",
    "application/vnd.apple.mpegurl",
    "audio/mpegurl",
    "audio/x-mpegurl",
    "application/dash+xml",
]

export function isHLSResponse(url: string, contentType: string | null | undefined) {
    if (contentType && HLS_CONTENT_TYPES.some(type => contentType.toLowerCase().startsWith(type))) {
        return true
    }
    try {
        const path = new URL(url).pathname.toLowerCase()
        return path.endsWith(".m3u8") || path.endsWith(".mpd")
    } catch (e) {
        return false
    }
}

export const MAX_HLS_PLAYLIST_SIZE = 2 * 1024 * 1024 // 2MiB