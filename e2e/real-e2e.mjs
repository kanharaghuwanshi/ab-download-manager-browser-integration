// MyIDM e2e: real end-to-end check. A REAL MyIDM must already run on 15151.
// Opens a throwaway Chrome/Edge profile with the built extension (silent add + silent start enabled in that
// profile only), clicks a link to a real file on a local page, then waits until the app reports the download
// as Completed in %USERPROFILE%\.myidm and checks size/SHA-256 and that the browser did not keep its own copy.
//
// Usage: node real-e2e.mjs --browser chrome|edge --url <file url> [--sha256 <hex>] [--timeout-min 20] [--keep-file]
//        [--extension <unpacked dir>] [--data-dir .myidm]
import puppeteer from "puppeteer-core";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const opt0 = n => (process.argv.indexOf(n) >= 0 ? process.argv[process.argv.indexOf(n) + 1] : null);
const extensionDir = opt0("--extension") ? path.resolve(opt0("--extension")) : path.resolve(here, "..", "dist", "chrome");
const BROWSERS = {
    chrome: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    edge: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
};
const args = process.argv.slice(2);
const opt = (n, d) => (args.indexOf(n) >= 0 ? args[args.indexOf(n) + 1] : d);
const name = opt("--browser", "chrome");
const url = opt("--url", null);
const expectedSha = opt("--sha256", null)?.toLowerCase();
const timeoutMin = Number(opt("--timeout-min", "20"));
if (!url) throw new Error("--url is required");
// MyIDM keeps its data in .myidm (D-037); --data-dir .abdm for an older build
const listDir = path.join(os.homedir(), opt("--data-dir", ".myidm"), "config", "download_db", "downloadlist");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const readItems = () => fs.existsSync(listDir) ? fs.readdirSync(listDir).filter(f => /^\d+\.json$/.test(f)).map(f => {
    try { return JSON.parse(fs.readFileSync(path.join(listDir, f), "utf8")); } catch { return null; }
}).filter(Boolean) : [];
const sha256 = file => new Promise((res, rej) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(file).on("data", d => h.update(d)).on("end", () => res(h.digest("hex"))).on("error", rej);
});

const before = new Set(readItems().map(i => i.id));
const page = http.createServer((req, res) => {
    res.writeHead(200, {"Content-Type": "text/html"});
    res.end(`<!doctype html><title>real e2e</title><a id="go" href="${url}">download</a>`);
});
await new Promise(r => page.listen(0, "127.0.0.1", r));

const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `abdm-real-${name}-`));
const browser = await puppeteer.launch({
    executablePath: BROWSERS[name], headless: true, pipe: true, enableExtensions: [extensionDir], userDataDir,
    args: ["--no-first-run", "--no-default-browser-check"],
});
const browserDownloads = [];
try {
    const cdp = await browser.target().createCDPSession();
    await cdp.send("Browser.setDownloadBehavior", {behavior: "allow", downloadPath: path.join(userDataDir, "dl"), eventsEnabled: true});
    cdp.on("Browser.downloadWillBegin", e => browserDownloads.push({guid: e.guid, state: "started"}));
    cdp.on("Browser.downloadProgress", e => {
        const d = browserDownloads.find(x => x.guid === e.guid);
        if (d && e.state !== "inProgress") d.state = e.state;
    });
    const target = await browser.waitForTarget(t => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"), {timeout: 15000});
    const worker = await target.worker();
    // only this throwaway profile: add and start without the app's dialog
    await worker.evaluate(() => chrome.storage.local.set({silentAddDownload: true, silentStartDownload: true}));
    await sleep(2500);
    const tab = await browser.newPage();
    await tab.goto(`http://127.0.0.1:${page.address().port}/`);
    const t0 = Date.now();
    await tab.click("#go");
    console.log(`[${name}] clicked ${url}`);

    let item = null;
    while (Date.now() - t0 < timeoutMin * 60_000) {
        await sleep(2000);
        item = readItems().find(i => !before.has(i.id));
        if (item && (item.status === "Completed" || item.status === "Error")) break;
    }
    const secs = (Date.now() - t0) / 1000;
    if (!item) throw new Error(`the app never received the download (browser own download: ${browserDownloads.map(d => d.state).join("+") || "none"})`);
    const file = path.join(item.folder, item.name);
    const size = fs.existsSync(file) ? fs.statSync(file).size : -1;
    const sha = size > 0 ? await sha256(file) : null;
    const result = {
        browser: name, status: item.status, file, size, contentLength: item.contentLength, seconds: Math.round(secs),
        sha256: sha, shaOk: expectedSha ? sha === expectedSha : null,
        browserOwnDownload: browserDownloads.map(d => d.state).join("+") || "none",
    };
    console.log(`[${name}] RESULT ${JSON.stringify(result)}`);
    if (!args.includes("--keep-file") && size > 0) fs.rmSync(file);
} finally {
    await browser.close().catch(() => {});
    page.close();
    fs.rmSync(userDataDir, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
}
