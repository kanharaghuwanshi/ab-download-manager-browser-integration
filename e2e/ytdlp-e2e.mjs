// MyIDM e2e: "Download video on this page (yt-dlp)" in the popup and in the context menu.
// With the mock app the request is checked; with --real-app the packaged app downloads the video of a local page (or of
// --url, from the internet) and the file is checked (needs ffmpeg/ffprobe).
//
// Usage: node ytdlp-e2e.mjs [--browser chrome|edge] [--real-app [--url <video page>]] [--keep]
import puppeteer from "puppeteer-core";
import {execFileSync, spawnSync} from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {startMockApp} from "./servers.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const BROWSERS = {
    chrome: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    edge: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
};
const args = process.argv.slice(2);
const opt = (n, d) => (args.indexOf(n) >= 0 ? args[args.indexOf(n) + 1] : d);
const name = opt("--browser", "chrome");
const realApp = args.includes("--real-app");
const listDir = path.join(os.homedir(), ".abdm", "config", "download_db", "downloadlist");
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (ok, text) => { console.log(`${ok ? "ok  " : "FAIL"} ${text}`); failed ||= !ok; };
const readItems = () => fs.existsSync(listDir) ? fs.readdirSync(listDir).filter(f => /^\d+\.json$/.test(f))
    .map(f => { try { return JSON.parse(fs.readFileSync(path.join(listDir, f), "utf8")); } catch { return null; } }).filter(Boolean) : [];

const work = fs.mkdtempSync(path.join(os.tmpdir(), "abdm-ytdlp-site-"));
const video = path.join(work, "video.mp4");
if (realApp) execFileSync("ffmpeg", ["-y", "-nostdin", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=60",
    "-f", "lavfi", "-i", "sine=duration=60", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", video]);
const site = http.createServer((req, res) => {
    if (req.url.startsWith("/video.mp4") && !realApp) { res.writeHead(404); return res.end(); }
    if (req.url.startsWith("/video.mp4")) {
        const size = fs.statSync(video).size, range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || "");
        const from = range ? Number(range[1]) : 0, to = range && range[2] ? Number(range[2]) : size - 1;
        res.writeHead(range ? 206 : 200, {"Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Content-Length": to - from + 1,
            ...(range ? {"Content-Range": `bytes ${from}-${to}/${size}`} : {})});
        return req.method === "HEAD" ? res.end() : fs.createReadStream(video, {start: from, end: to}).pipe(res);
    }
    res.writeHead(200, {"Content-Type": "text/html", "Set-Cookie": "session=secret; Path=/"});
    res.end(`<!doctype html><title>Video page: test? ${site.address().port}</title><a href='/watch?v=2'>other</a><video><source src='/video.mp4' type='video/mp4'></video>`);
});
await new Promise(r => site.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${site.address().port}`;
const pageUrl = opt("--url", `${base}/watch?v=1&list=abc`);
const app = realApp ? null : await startMockApp(15151);
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `abdm-ytdlp-${name}-`));
const browser = await puppeteer.launch({
    executablePath: BROWSERS[name], headless: true, pipe: true, enableExtensions: [path.resolve(here, "..", "dist", "chrome")],
    userDataDir, args: ["--no-first-run", "--no-default-browser-check"],
});
try {
    const target = await browser.waitForTarget(t => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"), {timeout: 15000});
    const worker = await target.worker();
    await sleep(2000);
    await worker.evaluate(() => chrome.storage.local.set({silentAddDownload: true, silentStartDownload: true}));
    await sleep(2500);
    const page = await browser.newPage();
    page.on("dialog", d => { console.log("     page dialog:", d.message()); void d.dismiss(); });
    await page.goto(pageUrl, {waitUntil: "domcontentloaded"});
    await page.bringToFront();
    const before = new Set(readItems().map(i => i.id));

    // the popup as a tab in the background, so the video page stays the active one like with the real popup
    const extensionId = new URL(target.url()).host;
    const popupPath = await worker.evaluate(() => chrome.runtime.getManifest().action.default_popup);
    const openPopup = async () => {
        await worker.evaluate(url => chrome.tabs.create({url, active: false}), `chrome-extension://${extensionId}/${popupPath}`);
        const t = await browser.waitForTarget(t => t.url().endsWith(popupPath) && t.type() === "page", {timeout: 10000});
        const p = await t.page();
        await p.waitForSelector("[data-testid=ytdlp]", {timeout: 10000});
        return p;
    };
    const popup = await openPopup();
    console.log("popup:", (await popup.$eval("[data-testid=ytdlp]", e => e.innerText)));
    await popup.$eval("[data-testid=ytdlp]", e => e.click());
    await sleep(2000);
    if (app) {
        const last = () => app.adds.at(-1)?.body?.items?.[0];
        check(app.adds.length === 1, `popup: one request, got ${app.adds.length}`);
        check(last()?.type === "ytdlp" && last()?.link === page.url(), `popup: ${last()?.type} ${last()?.link}`);
        check(!JSON.stringify(app.adds).includes("secret"), "no cookie is sent");
        const menu = (info, tab) => worker.evaluate((i, t) => chrome.contextMenus.onClicked.dispatch(i, t), {menuItemId: "download-with-ytdlp", ...info}, tab);
        await menu({pageUrl: page.url()}, {id: 1, url: page.url()});
        await sleep(1500);
        check(app.adds.length === 2 && last()?.type === "ytdlp" && last()?.link === page.url(), `menu on the page: ${last()?.link}`);
        await menu({pageUrl: page.url(), linkUrl: `${base}/watch?v=2`}, {id: 1, url: page.url()});
        await sleep(1500);
        check(app.adds.length === 3 && last()?.link === `${base}/watch?v=2`, `menu on a link: ${last()?.link}`);
        await menu({pageUrl: "chrome://extensions/", linkUrl: "javascript:alert(1)"}, {id: 1, url: "chrome://extensions/"});
        await sleep(1500);
        check(app.adds.length === 3, "other addresses are not sent");
        const second = await browser.newPage();
        await second.goto("about:blank");
        await second.bringToFront();
        const popup2 = await openPopup();
        await popup2.$eval("[data-testid=ytdlp]", e => e.click());
        await sleep(1500);
        check(app.adds.length === 3, "popup on an empty tab sends nothing");
    } else {
        let item = null, status = "";
        const end = Date.now() + 10 * 60_000;
        while (Date.now() < end) {
            await sleep(1000);
            item = readItems().find(i => !before.has(i.id));
            if (item && item.status !== status) console.log(`     ${item.status} ${item.name}`);
            status = item?.status ?? "";
            if (["Completed", "Error"].includes(status)) break;
        }
        check(item?.status === "Completed", `app finished: ${item?.status} ${item?.name}`);
        if (item?.status === "Completed") {
            const file = path.join(item.folder, item.name);
            const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,height", "-of", "compact", file], {encoding: "utf8"});
            const decode = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-i", file, "-f", "null", "-"], {encoding: "utf8", maxBuffer: 1e8});
            console.log("     ", `${(fs.statSync(file).size / 1e6).toFixed(1)} MB`, probe.stdout.trim().replace(/\r?\n/g, " | "));
            check(/codec_type=video/.test(probe.stdout) && /codec_type=audio/.test(probe.stdout), "has video and audio");
            check(decode.stderr.trim() === "", `decodes without errors ${decode.stderr.trim().split("\n").slice(0, 2).join(" / ")}`);
            check(item.contentLength === fs.statSync(file).size, "size in the list is the size of the file");
            if (!args.includes("--keep")) fs.rmSync(file);
        }
    }
} finally {
    await browser.close().catch(() => {});
    site.close();
    app?.server.close();
    for (const d of [userDataDir, work]) fs.rmSync(d, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
}
process.exitCode = failed ? 1 : 0;
