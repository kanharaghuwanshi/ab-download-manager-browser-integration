# Store listing: MyIDM Browser Integration

Everything needed to submit the extension to the **Microsoft Edge Add-ons** store (free developer account) and the
**Chrome Web Store** (one-time USD 5 developer fee). Submitting needs the owner's own account; nothing here is submitted
automatically.

## Package
1. `npm ci`, `npm run build:chrome`, `npm run package:zips`.
2. Upload `dist/packages/MyIDM-Browser-Integration-<version>-store.zip`. It is the same build as the unpacked one, without
   the manifest `"key"` (the stores refuse it and give the extension its own ID).
3. **After the store gives the extension its ID:** add `chrome-extension://<store id>/` to the allowed origins of the app's
   native messaging host (`NativeMessaging.kt`, next to `MYIDM_CHROME_EXTENSION_ORIGIN`) and release a new MyIDM version, so the
   store build can talk to the app over native messaging. The HTTP connection to the app (port 15151) works without this.

## Assets (in this folder)
| File | Use |
|---|---|
| `icon-128.png` | Store icon (128 × 128) |
| `screenshots/screenshot-1.png` … `-3.png` | Screenshots (1280 × 800) |
| `promo-small-440x280.png` | Small promo tile (Chrome Web Store) |

## Texts
**Name:** MyIDM Browser Integration

**Short description (max 132 characters):**
Send downloads from Chrome and Edge to MyIDM, a free download manager for Windows with multi-connection downloads and resume.

**Category:** Productivity (Chrome: *Tools*)

**Language:** English

**Detailed description:**
```
MyIDM Browser Integration connects Chrome and Microsoft Edge to MyIDM, a free and open-source download manager for Windows.

When you download a file, the extension hands it to the MyIDM app, which downloads it over several connections at once
and can resume it after a crash or a lost connection.

Features
• Takes over downloads from the browser (you choose the file types, a minimum size and sites to skip)
• "Download with MyIDM", "Download selected links" and "Download all links on this page" in the right-click menu
• Detects HLS and DASH video streams on a page and lets MyIDM download them
• "Download video on this page" for well-known video sites (handled by yt-dlp inside MyIDM)
• If MyIDM is not running, the browser keeps the download, so nothing is lost

Requirements
The free MyIDM app for Windows 10/11 must be installed: https://myidm.vercel.app

Privacy
The extension sends download links, and the cookies and headers needed to download them, only to the MyIDM app on your own
computer (127.0.0.1). It does not collect, store or send any data to other servers.

MyIDM is based on AB Download Manager and is not made or endorsed by the AB Download Manager team.
Source code: https://github.com/kanharaghuwanshi/ab-download-manager-browser-integration
```

**Website:** https://myidm.vercel.app
**Support:** https://github.com/kanharaghuwanshi/myidm/issues
**Privacy policy URL:** https://myidm.vercel.app/privacy

## Single purpose (Chrome Web Store)
Hand downloads from the browser to the MyIDM download manager app on the user's computer.

## Permission justifications
| Permission | Why |
|---|---|
| `downloads` | Notice new browser downloads, pause them, and cancel them once MyIDM has taken them over (or resume them if it has not). |
| `webRequest` | Read response headers (content type, size, file name) to recognise downloads and HLS/DASH video streams. |
| `cookies` | Pass the site's cookies for the file to MyIDM, so downloads that need a login still work. |
| `contextMenus` | "Download with MyIDM", "Download selected links", "Download all links on this page", "Download video on this page". |
| `tabs` | Know the page a download or video belongs to (its address is sent as the referrer). |
| `storage` | Save the extension's settings. |
| `notifications` | Tell the user when MyIDM is not running or refused a download. |
| `nativeMessaging` | Talk to the MyIDM app through its native messaging host when available. |
| `scripting` | Inject the small page hook that notices video playlists created by the page. |
| Host permission `*://*/*` | Downloads and video streams can come from any site. |

**Remote code:** No. All code is in the package.

## Data usage (both stores)
- Collected: none. Sent to: only the MyIDM app on the same computer.
- Not sold, not used for anything unrelated to downloading, not used for credit decisions.
