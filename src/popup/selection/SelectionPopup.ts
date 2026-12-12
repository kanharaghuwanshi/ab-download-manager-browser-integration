import { PositionInPage } from "~/utils/MouseUtil";
import browser from "webextension-polyfill";
import { CLOSE_SVG, LOGO_SVG, PAGE_UI_STYLES } from "~/popup/PageUiStyles";

const AB_DM_POPUP_CLASSNAME = "ab_dm_popup_class";
let showingPopup = false;

let onClickListener = () => {};

export function setOnPopupClicked(listener: () => void) {
    onClickListener = listener;
}
export function showAddDownloadPopupUi(position: PositionInPage) {
    if (showingPopup) {
        closeAddDownloadPopupUi();
    }
    const el = createUi(
        position,
        () => {
            try {
                onClickListener();
            } finally {
                closeAddDownloadPopupUi();
            }
        },
        closeAddDownloadPopupUi
    );
    showingPopup = true;
}

export function closeAddDownloadPopupUi() {
    document.removeEventListener("mousedown", closeAddDownloadPopupUi);
    document.body.querySelectorAll(`.${AB_DM_POPUP_CLASSNAME}`).forEach((el) => {
        el.remove();
    });
    showingPopup = false;
}

function createUi(position: PositionInPage, onAction: () => void, onCancel: () => void) {
    const el = document.createElement("div");

    // Create shadow root
    const shadowRoot = el.attachShadow({ mode: "open" });
    const downloadSelectedText = browser.i18n.getMessage("selection_popup_download_selected");
    
    // Create style element using textContent to avoid CSP violation
    const styleEl = document.createElement("style");
    styleEl.textContent = PAGE_UI_STYLES + `
    .card { display: flex; align-items: stretch; height: 30px; }
    .download-btn { padding: 0 10px; font-weight: 500; white-space: nowrap; }
    .close-btn { border-left: 1px solid #3a3b40; }
    `;
    shadowRoot.appendChild(styleEl);

    // Create HTML content without inline style
    const popupString = `
<div dir="ltr" class="card">
    <button type="button" class="download-btn">
        <span class="icon">${LOGO_SVG}</span>
        <span>${downloadSelectedText}</span>
    </button>
    <button type="button" class="close close-btn" aria-label="Close">${CLOSE_SVG}</button>
</div>
    `;

    // Append the popup content to the shadow root
    const container = document.createElement("div");
    container.innerHTML = popupString;
    shadowRoot.appendChild(container.firstElementChild!);

    el.classList.add(AB_DM_POPUP_CLASSNAME);

    el.style.position = "absolute";
    document.body.append(el);

    const elWidth = el.getBoundingClientRect().width;
    const offsetX =
        position.x + elWidth >= window.innerWidth ? window.innerWidth - (elWidth + getScrollbarWidth()) : position.x;
    const offsetY = position.y;

    shadowRoot.querySelector(".download-btn")?.addEventListener("mousedown", (event) => {
        event.stopPropagation();
        onAction();
    });

    shadowRoot.querySelector(".close-btn")?.addEventListener("mousedown", (event) => {
        event.stopPropagation();
        onCancel();
    });

    el.style.zIndex = "9999";
    el.style.top = offsetY + "px";
    el.style.left = offsetX + "px";

    return el;
}

function getScrollbarWidth() {
    return window.innerWidth - document.body.clientWidth;
}
