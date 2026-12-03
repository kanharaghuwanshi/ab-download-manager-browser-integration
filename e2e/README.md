# e2e — browser capture tests (MyIDM)

Loads the built extension (`../dist/chrome`) into **throwaway** Chrome / Edge profiles with puppeteer-core
(the installed browsers, nothing is downloaded) and checks what happens for every kind of download.
Your normal browser profiles are never touched.

```powershell
cd ..; npm run build:chrome; cd e2e
npm ci
node run.mjs                         # Chrome + Edge, mock app accepts   -> results/latest.md
node run.mjs --app-mode slow         # mock app accepts after 2 s
node run.mjs --app-mode reject       # mock app answers 500 to /add      -> results/app-reject.md
node run.mjs --app-mode down         # no app at all                     -> results/app-down.md
node run.mjs --no-extension          # control: what the browser does by itself
node run.mjs --browser edge --only plain,cookie --headful
node servers.mjs --mock-app          # just serve the test page (http://127.0.0.1:18080/) + mock app, click by hand
node media-e2e.mjs [--case hls,dash,once,blob,referer] [--real-app] [--stream <m3u8/mpd>] [--pick 180p]   # HLS/DASH, needs ffmpeg
node ytdlp-e2e.mjs [--real-app [--url <video page>]]   # "Download video on this page"; --real-app needs ffmpeg
node nm-check.mjs                    # native messaging ping (needs the packaged app's manifest registered)
node real-e2e.mjs --browser chrome --url <real file url> --sha256 <hex>   # needs the REAL app on 15151
```

- `servers.mjs` — local test site (19 cases: plain, redirect, Content-Disposition, `<a download>`, JS, new tab,
  iframe, POST, blob, data, cookie, referer, unregistered type, no name, cross-origin, tiny, cross-origin
  redirect, mp4) and a mock of the app's integration server (`/ping`, `/add`, `/queues`).
- `run.mjs` — the matrix runner. Port 15151 must be free (close AB Download Manager first).
- Results of the last measured run are summarised in the app repo: `docs/BROWSER-CAPTURE-RESULTS.md`.
