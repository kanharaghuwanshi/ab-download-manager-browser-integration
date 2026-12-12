import {DownloadableMedia} from "~/media/MediaOnTab"
import browser from "webextension-polyfill"
import {CLOSE_SVG, LOGO_SVG, PAGE_UI_STYLES} from "~/popup/PageUiStyles"

let popupEl: HTMLDivElement | null = null
let dismissed = false
let listVisible = false // start collapsed
let onItemClick: ((item: DownloadableMedia) => void) | undefined

const STYLES = PAGE_UI_STYLES + `
    .header { display: flex; align-items: stretch; height: 30px; }
    .toggle { padding: 0 8px 0 10px; font-weight: 500; }
    .count { color: #94959b; font-weight: 400; }
    .list { border-top: 1px solid #3a3b40; padding: 4px; max-height: 50vh; max-width: 360px; overflow: auto; scrollbar-width: thin; }
    .list[hidden] { display: none; }
    .abdm-media-item { width: 100%; flex-direction: column; align-items: start; gap: 1px; padding: 5px 8px; border-radius: 5px; }
    .title { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #ececec; }
    .details { font-size: 11px; color: #94959b; }
`

/**
 * Create the main popup element
 */
function createPopup() {
    if (popupEl) return popupEl
    const host = document.createElement("div")
    host.className = "abdm-extension"
    host.style.cssText = "position:fixed;top:8px;left:8px;z-index:999999;"
    const root = host.attachShadow({mode: "open"})

    // Create style element using textContent to avoid CSP violation
    const styleEl = document.createElement("style")
    styleEl.textContent = STYLES
    const card = document.createElement("div")
    card.className = "card"
    card.dir = "ltr"
    card.innerHTML = `
      <div class="header">
        <button type="button" class="toggle">
          <span class="icon">${LOGO_SVG}</span>
          <span class="label"></span>
          <span class="count"></span>
        </button>
        <button type="button" class="close" aria-label="Close">${CLOSE_SVG}</button>
      </div>
      <div class="list" hidden></div>
    `
    card.querySelector(".label")!.textContent = browser.i18n.getMessage("download_media_title")
    card.querySelector<HTMLElement>(".toggle")!.onclick = () => toggleList()
    card.querySelector<HTMLElement>(".close")!.onclick = () => {
        dismissed = true
        host.remove()
        popupEl = null
    }
    root.append(styleEl, card)

    document.body.appendChild(host)
    popupEl = host
    toggleList(listVisible)
    return host
}

function getBiggestMediaPlayer() {
    return Array.from(document.querySelectorAll<HTMLMediaElement>("video, audio"))
        .filter(el => el instanceof HTMLVideoElement || el instanceof HTMLAudioElement)
        .sort((a, b) => {
            const areaA = a.clientWidth * a.clientHeight
            const areaB = b.clientWidth * b.clientHeight
            return areaB - areaA
        })[0] || null
}

/**
 * Set the click listener for media items
 */
export function setItemClickListener(callback: (item: DownloadableMedia) => void) {
    onItemClick = callback
}

/**
 * Update the popup with a list of media items
 */
export function updatePopup(items: DownloadableMedia[]) {
    if (dismissed) return

    if (!items || items.length === 0) {
        popupEl?.remove()
        popupEl = null
        return
    }

    const popup = createPopup()

    const root = popup.shadowRoot!
    root.querySelector(".count")!.textContent = String(items.length)

    root.querySelector(".list")!.replaceChildren(...items.map((item) => {
        const el = document.createElement("button")
        el.type = "button"
        el.className = "abdm-media-item"
        const title = document.createElement("span")
        title.className = "title"
        title.textContent = item.displayName ?? "Unnamed media"
        const details = document.createElement("span")
        details.className = "details"
        details.textContent = [
            item.duration,
            item.size,
            item.resolution,
            item.bandwidth,
            item.extension,
        ].filter(Boolean).join(" · ")
        el.append(title, details)
        el.onclick = () => {
            onItemClick?.(item)
        }
        return el
    }))

    // Position near video/audio or fallback top-left
    const media = getBiggestMediaPlayer()
    if (media) {
        const rect = media.getBoundingClientRect()
        popup.style.position = "absolute" // near media
        popup.style.top = `${Math.max(rect.top - popup.offsetHeight - 2 + window.scrollY, 2)}px`
        popup.style.left = `${rect.left + window.scrollX}px`
    } else {
        popup.style.position = "fixed"
        popup.style.top = "8px"
        popup.style.left = "8px"
    }
}

/**
 * Toggle the visibility of the list manually
 */
export function toggleList(
    visible?: boolean,
) {
    if (!popupEl) return
    const listContainer = popupEl.shadowRoot!.querySelector<HTMLDivElement>(".list")
    if (!listContainer) return
    switch (visible) {
        case undefined:
            listVisible = !listVisible
            break
        default:
            listVisible = visible
    }
    listContainer.hidden = !listVisible
}
