// MyIDM (D-040): a download button on every video and file link of the page, while the "page download buttons"
// option is on. Video pages (YouTube thumbnails, players…) go to yt-dlp, file links and plain <video> files are
// downloaded directly. The app shows its Add Download window or not (its own option, offered in that window).
import {sendMessage} from "webext-bridge/content-script";
import {DefinedCommands} from "~/message/Commands";
import {DownloadRequestItem} from "~/interfaces/DownloadRequestItem";
import * as Configs from "~/configs/Config";

const HOST_TAG = "myidm-page-button"
const SCAN_INTERVAL_MS = 600
const MIN_VIDEO_WIDTH = 160
const MIN_VIDEO_HEIGHT = 90

type Kind = "overlay" | "inline"

interface Tracked {
    host: HTMLElement
    /** the element that has to stay on the page and keep qualifying, or the button goes */
    stillValid: () => boolean
}

const tracked = new Map<Element, Tracked>()
let observer: MutationObserver | null = null
let scanTimer: ReturnType<typeof setTimeout> | null = null
let enabled = false

export function boot() {
    Configs.getOnChanged().subscribe((config) => {
        setEnabled(config.pageDownloadButtons)
    })
}

function setEnabled(value: boolean) {
    if (value === enabled) return
    enabled = value
    if (value) {
        observer = new MutationObserver(scheduleScan)
        observer.observe(document.documentElement, {childList: true, subtree: true, attributes: true, attributeFilter: ["href", "src"]})
        // single-page sites (YouTube) change the address without a reload
        window.addEventListener("yt-navigate-finish", scheduleScan)
        scan()
    } else {
        observer?.disconnect()
        observer = null
        window.removeEventListener("yt-navigate-finish", scheduleScan)
        if (scanTimer) clearTimeout(scanTimer)
        scanTimer = null
        tracked.forEach((t) => t.host.remove())
        tracked.clear()
    }
}

/** throttled, not debounced: some pages change all the time (a playing video) and would never get scanned */
function scheduleScan() {
    if (!enabled || scanTimer) return
    scanTimer = setTimeout(() => {
        scanTimer = null
        scan()
    }, SCAN_INTERVAL_MS)
}

// ---------------------------------------------------------------- what qualifies

function hostIs(u: URL, domain: string) {
    return u.hostname === domain || u.hostname.endsWith("." + domain)
}

/** a page whose video yt-dlp can download; returns the link to give it, or null */
export function videoPageLink(href: string): string | null {
    let u: URL
    try {
        u = new URL(href)
    } catch {
        return null
    }
    if (!/^https?:$/.test(u.protocol)) return null
    if (hostIs(u, "youtube.com") || hostIs(u, "youtube-nocookie.com")) {
        const v = u.searchParams.get("v")
        // only the video, not the playlist it was opened from
        if (u.pathname === "/watch" && v) return `https://www.youtube.com/watch?v=${encodeURIComponent(v)}`
        const shorts = u.pathname.match(/^\/(shorts|live|embed)\/([\w-]{6,})/)
        if (shorts) return `https://www.youtube.com/${shorts[1] === "shorts" ? "shorts/" : "watch?v="}${shorts[2]}`
        return null
    }
    if (hostIs(u, "youtu.be")) {
        const id = u.pathname.slice(1)
        return /^[\w-]{6,}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null
    }
    if (hostIs(u, "vimeo.com") && /^\/(\d+)(\/|$)/.test(u.pathname)) return u.origin + u.pathname
    if (hostIs(u, "dailymotion.com") && u.pathname.startsWith("/video/")) return u.origin + u.pathname
    if (hostIs(u, "twitch.tv") && /^\/(videos\/\d+|[\w-]+\/clip\/[\w-]+)/.test(u.pathname)) return u.origin + u.pathname
    if (hostIs(u, "instagram.com") && /^\/(reel|reels|p)\/[\w-]+/.test(u.pathname)) return u.origin + u.pathname
    if (hostIs(u, "tiktok.com") && /^\/@[^/]+\/video\/\d+/.test(u.pathname)) return u.origin + u.pathname
    if (hostIs(u, "facebook.com") && (/^\/(reel|watch)\b/.test(u.pathname) || /\/videos\//.test(u.pathname))) return u.href
    return null
}

function fileExtensionOf(href: string): string | null {
    try {
        const u = new URL(href)
        if (!/^https?:$/.test(u.protocol)) return null
        const last = u.pathname.split("/").pop() ?? ""
        const dot = last.lastIndexOf(".")
        return dot > 0 ? decodeURIComponent(last.slice(dot + 1)).toLowerCase() : null
    } catch {
        return null
    }
}

function isFileLink(a: HTMLAnchorElement) {
    const ext = fileExtensionOf(a.href)
    return !!ext && Configs.getLatestConfig().registeredFileTypes.includes(ext)
}

/** a video link that shows a picture (thumbnail), not a title text link next to it */
function isThumbnailVideoLink(a: HTMLAnchorElement) {
    return !!videoPageLink(a.href) && !!a.querySelector("img, yt-image, picture")
}

function isBigEnough(el: Element) {
    const r = el.getBoundingClientRect()
    return r.width >= MIN_VIDEO_WIDTH && r.height >= MIN_VIDEO_HEIGHT
}

/** the link to download for a <video>, read when clicked: a direct file, or the page itself through yt-dlp */
function itemForVideo(video: HTMLVideoElement): DownloadRequestItem | null {
    const src = video.currentSrc || video.src
    const page = location.href
    if (/^https?:\/\//i.test(src) && !videoPageLink(page)) {
        return {link: src, downloadPage: page, headers: null, description: null, suggestedName: null, type: "http"}
    }
    // blob:/MediaSource players (YouTube and most streaming sites): yt-dlp reads the page
    const link = videoPageLink(page) ?? page
    return {link, downloadPage: page, headers: null, description: null, suggestedName: null, type: "ytdlp"}
}

function isWantedVideo(video: HTMLVideoElement) {
    if (!isBigEnough(video)) return false
    // a hover preview inside a thumbnail link: the link has its own button
    if (video.closest("a[href]")) return false
    if (hostIs(new URL(location.href), "youtube.com")) {
        // on YouTube only the real player of a video page, not the previews of the home page
        return !!videoPageLink(location.href) && !!video.closest("#movie_player, .html5-video-player")
            && !video.closest("ytd-video-preview")
    }
    return true
}

// ---------------------------------------------------------------- scan

function scan() {
    if (!enabled) return
    // drop buttons whose element went away or changed (sites reuse elements for other items)
    tracked.forEach((t, el) => {
        if (!el.isConnected || !t.host.isConnected || !t.stillValid()) {
            t.host.remove()
            tracked.delete(el)
        }
    })
    document.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((a) => {
        if (tracked.has(a) || a.closest(HOST_TAG)) return
        if (isThumbnailVideoLink(a)) {
            attach(a, a, "overlay", () => isThumbnailVideoLink(a), () => {
                const link = videoPageLink(a.href)
                return link ? {link, downloadPage: location.href, headers: null, description: null, suggestedName: null, type: "ytdlp"} : null
            })
        } else if (isFileLink(a)) {
            attach(a, a, "inline", () => isFileLink(a), () => ({
                link: a.href, downloadPage: location.href, headers: null, description: null,
                suggestedName: null, type: "http",
            }))
        }
    })
    document.querySelectorAll("video").forEach((video) => {
        if (tracked.has(video) || !video.parentElement || !isWantedVideo(video)) return
        attach(video, video.parentElement, "overlay", () => !!video.parentElement, () => itemForVideo(video))
    })
}

function attach(
    target: Element,
    container: HTMLElement,
    kind: Kind,
    stillValid: () => boolean,
    getItem: () => DownloadRequestItem | null,
) {
    const host = createButton(kind, getItem)
    if (kind === "overlay") {
        if (getComputedStyle(container).position === "static") {
            container.style.position = "relative"
        }
        container.appendChild(host)
    } else {
        container.insertAdjacentElement("afterend", host)
    }
    tracked.set(target, {host, stillValid})
}

// ---------------------------------------------------------------- the button

const ICON = `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path fill="currentColor" d="M11 4h2v8.6l3.3-3.3 1.4 1.4L12 16.4 6.3 10.7l1.4-1.4L11 12.6V4zM5 18h14v2H5z"/></svg>`
const DONE = `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path fill="currentColor" d="M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6L20.1 8.4 18.7 7z"/></svg>`
const FAIL = `<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path fill="currentColor" d="M18.3 7.1 16.9 5.7 12 10.6 7.1 5.7 5.7 7.1l4.9 4.9-4.9 4.9 1.4 1.4 4.9-4.9 4.9 4.9 1.4-1.4-4.9-4.9z"/></svg>`

function createButton(kind: Kind, getItem: () => DownloadRequestItem | null): HTMLElement {
    const host = document.createElement(HOST_TAG)
    host.style.cssText = kind === "overlay"
        ? "all:initial;position:absolute;top:6px;left:6px;z-index:2147483000;display:block;"
        : "all:initial;display:inline-block;vertical-align:middle;margin-left:4px;"
    const shadow = host.attachShadow({mode: "closed"})
    const style = document.createElement("style")
    const size = kind === "overlay" ? 28 : 18
    style.textContent = `
    button {
        all: initial;
        box-sizing: border-box;
        width: ${size}px; height: ${size}px;
        padding: ${kind === "overlay" ? 5 : 2}px;
        display: flex; align-items: center; justify-content: center;
        border-radius: ${kind === "overlay" ? 6 : 4}px;
        background: #1e1f22;
        color: #ececec;
        border: 1px solid rgba(255,255,255,0.16);
        box-shadow: 0 1px 3px rgba(0,0,0,0.35);
        cursor: pointer;
        opacity: 0.9;
        transition: opacity 150ms, background-color 150ms;
    }
    button:hover { opacity: 1; background: #3a7ba3; color: #ffffff; }
    button:focus-visible { outline: 2px solid #4791bf; outline-offset: 1px; }
    button.done { background: #1a7f37; }
    button.fail { background: #cf222e; }
    `
    const button = document.createElement("button")
    button.type = "button"
    button.title = "Download with MyIDM"
    button.setAttribute("aria-label", "Download with MyIDM")
    button.innerHTML = ICON
    shadow.append(style, button)

    // the button often sits inside a link: keep the page from opening it or starting its own hover handlers
    for (const type of ["pointerdown", "mousedown", "mouseup", "pointerup", "touchstart", "dblclick", "contextmenu"]) {
        host.addEventListener(type, (e) => e.stopPropagation())
    }
    host.addEventListener("click", (e) => {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
        const item = getItem()
        if (!item) return
        void send(item, button)
    }, true)
    return host
}

async function send(item: DownloadRequestItem, button: HTMLButtonElement) {
    let ok = false
    try {
        ok = !!await sendMessage(DefinedCommands.PAGE_BUTTON_DOWNLOAD, item as any, "background")
    } catch (e) {
        console.log("MyIDM: page button download failed", e)
    }
    button.classList.add(ok ? "done" : "fail")
    button.innerHTML = ok ? DONE : FAIL
    setTimeout(() => {
        button.classList.remove("done", "fail")
        button.innerHTML = ICON
    }, 1500)
}
