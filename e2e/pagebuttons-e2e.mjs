// MyIDM e2e (D-040): download buttons on page items. Mock app on 15151 (close MyIDM first).
// A local page with a YouTube-style thumbnail link, a title link to the same video, a file link, a big <video>, and a
// thumbnail added later. Checks: no buttons while the option is off; buttons on the right items when it is on; a click
// sends one request with fromPageButton and the right type/link and does not open the link; turning off removes them.
//
// Usage: node pagebuttons-e2e.mjs [--browser chrome|edge]
import puppeteer from "puppeteer-core";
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
const name = args.indexOf("--browser") >= 0 ? args[args.indexOf("--browser") + 1] : "chrome";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (ok, text) => { console.log(`${ok ? "ok  " : "FAIL"} ${text}`); failed ||= !ok; };

const IMG = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
const site = http.createServer((req, res) => {
    if (req.url.startsWith("/clip.mp4")) { res.writeHead(404); return res.end(); }
    res.writeHead(200, {"Content-Type": "text/html"});
    res.end(`<!doctype html><title>page buttons</title>
<a id="thumb" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1&index=3" style="display:block;width:320px;height:180px">
  <img src="${IMG}" width="320" height="180"></a>
<a id="title" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">Video title</a>
<p>File: <a id="file" href="/files/setup.zip">setup.zip</a> and <a id="html" href="/about.html">about</a></p>
<div><video id="vid" src="/clip.mp4" width="640" height="360"></video></div>
<div id="later"></div>`);
});
await new Promise(r => site.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${site.address().port}`;
const app = await startMockApp(15151);
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `myidm-pagebuttons-${name}-`));
const browser = await puppeteer.launch({
    executablePath: BROWSERS[name], headless: true, pipe: true, enableExtensions: [path.resolve(here, "..", "dist", "chrome")],
    userDataDir, args: ["--no-first-run", "--no-default-browser-check"], defaultViewport: {width: 1200, height: 1400},
});
try {
    const target = await browser.waitForTarget(t => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"), {timeout: 15000});
    const worker = await target.worker();
    await sleep(1500);
    const page = await browser.newPage();
    page.on("dialog", d => { console.log("     page dialog:", d.message()); void d.dismiss(); });
    if (process.env.PB_DEBUG) page.on("console", m => console.log("     console:", m.text()));
    await page.goto(base + "/", {waitUntil: "domcontentloaded"});
    await sleep(1500);
    const buttons = () => page.$$eval("myidm-page-button", els => els.map(e => {
        const r = e.getBoundingClientRect();
        const owner = e.parentElement?.id || e.previousElementSibling?.id || e.parentElement?.parentElement?.id || "?";
        return {owner: e.parentElement?.tagName === "A" || e.parentElement?.tagName === "DIV" && e.parentElement.querySelector("video") ? (e.parentElement.id || e.parentElement.querySelector("video")?.id) : owner,
            x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width};
    }));
    check((await buttons()).length === 0, "option off (default): no buttons");

    await worker.evaluate(() => chrome.storage.local.set({pageDownloadButtons: true}));
    let list = [];
    for (let end = Date.now() + 8000; Date.now() < end && list.length < 3;) { await sleep(300); list = await buttons(); }
    const owners = list.map(b => b.owner).sort();
    console.log("     buttons on:", owners.join(", "));
    check(JSON.stringify(owners) === JSON.stringify(["file", "thumb", "vid"].sort()), "buttons on the thumbnail, the file link and the video only");

    await page.evaluate(img => {
        document.getElementById("later").innerHTML =
            `<a id="late" href="https://youtu.be/abcdefghijk" style="display:block;width:200px;height:112px"><img src="${img}" width="200" height="112"></a>`;
    }, IMG);
    await sleep(1500);
    list = await buttons();
    check(list.some(b => b.owner === "late"), "a thumbnail added later gets a button");

    const click = async owner => {
        const b = (await buttons()).find(x => x.owner === owner);
        const before = app.adds.length;
        await page.mouse.click(b.x, b.y);
        await sleep(1500);
        return app.adds.length > before ? app.adds.at(-1).body : null;
    };
    let body = await click("thumb");
    check(page.url() === base + "/", `click on the thumbnail button does not open the link (${page.url()})`);
    check(body?.items?.[0]?.type === "ytdlp" && body.items[0].link === "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        `thumbnail -> ${body?.items?.[0]?.type} ${body?.items?.[0]?.link}`);
    check(body?.options?.fromPageButton === true, `options.fromPageButton = ${body?.options?.fromPageButton}`);
    body = await click("late");
    check(body?.items?.[0]?.link === "https://www.youtube.com/watch?v=abcdefghijk", `youtu.be -> ${body?.items?.[0]?.link}`);
    body = await click("file");
    check(body?.items?.[0]?.type === "http" && body.items[0].link === `${base}/files/setup.zip`, `file -> ${body?.items?.[0]?.type} ${body?.items?.[0]?.link}`);
    body = await click("vid");
    check(body?.items?.[0]?.type === "http" && body.items[0].link === `${base}/clip.mp4`, `video -> ${body?.items?.[0]?.type} ${body?.items?.[0]?.link}`);
    check(app.adds.length === 4 && app.adds.every(a => a.body.items.length === 1), `one request per click (${app.adds.length})`);

    await worker.evaluate(() => chrome.storage.local.set({pageDownloadButtons: false}));
    await sleep(1000);
    check((await buttons()).length === 0, "option off again: buttons removed");
} finally {
    await browser.close().catch(() => {});
    site.close();
    app.server.close();
    fs.rmSync(userDataDir, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
}
process.exitCode = failed ? 1 : 0;
