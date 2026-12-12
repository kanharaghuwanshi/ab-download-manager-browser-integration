// MyIDM (D-045): look of what the extension shows inside web pages, always in a shadow root. The same tokens as
// assets/css/styles.css (shadcn/ui), dark on every page so that it is seen on light and dark ones.
export const PAGE_UI_STYLES = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .card {
        font-family: "Segoe UI", system-ui, Roboto, Helvetica, Arial, sans-serif;
        font-size: 12px;
        line-height: 1.4;
        color: #e0e0e0;
        background: #1e1f22;
        border: 1px solid #3a3b40;
        border-radius: 8px;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
        overflow: hidden;
        user-select: none;
        animation: show 140ms ease-out;
    }
    @keyframes show { from { opacity: 0; } }
    button {
        all: unset;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 6px;
        cursor: pointer;
        transition: background-color 140ms;
    }
    button:hover { background: #2f3035; }
    button:focus-visible { box-shadow: inset 0 0 0 2px #4791bf; }
    .icon { width: 14px; height: 14px; flex-shrink: 0; }
    .close { padding: 0 8px; color: #94959b; }
    .close:hover { color: #ffffff; }
    .close svg { display: block; width: 12px; height: 12px; }
`

export const LOGO_SVG = `<svg width="100%" height="100%" viewBox="88 100 336 336" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs><linearGradient id="m" x1="118" y1="104" x2="394" y2="432" gradientUnits="userSpaceOnUse"><stop stop-color="#10B981"/><stop offset="1" stop-color="#0EA5E9"/></linearGradient></defs>
        <g fill="url(#m)"><rect x="162" y="150" width="44" height="112" rx="22"/><rect x="234" y="104" width="44" height="158" rx="22"/><rect x="306" y="174" width="44" height="88" rx="22"/><path d="M132 236 H380 L256 352 Z" stroke="url(#m)" stroke-width="24" stroke-linejoin="round"/></g>
        <path d="M118 318 V372 Q118 412 158 412 H354 Q394 412 394 372 V318" stroke="url(#m)" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`

export const CLOSE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" xmlns="http://www.w3.org/2000/svg"><path d="M18 6 6 18M6 6l12 12"/></svg>`
