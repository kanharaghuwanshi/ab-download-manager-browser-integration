// MyIDM e2e runner: loads the built extension (dist/chrome) into a throwaway Chrome/Edge profile, clicks every
// case on the local test page and records, per case, what the (mock) app received and what the browser did with
// its own download.
//
// Usage:  node run.mjs [--browser chrome|edge|all] [--headful] [--only id,id] [--real-app]
//   --real-app   do not start the mock app; talk to a real AB Download Manager already running on 15151
//                (then "captured" can't be read from here; use it for manual end-to-end checks)
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {CASES, startMockApp, startSite} from "./servers.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const extensionDir = path.resolve(here, "..", "dist", "chrome");
const BROWSERS = {
    chrome: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    edge: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
};

const args = process.argv.slice(2);
const opt = (name, def) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : def;
};
const which = opt("--browser", "all");
const only = opt("--only", null)?.split(",");
const headful = args.includes("--headful");
const realApp = args.includes("--real-app");
const noExtension = args.includes("--no-extension"); // control run: what the browser does by itself
// mock app behaviour: accept (default) | slow (accepts after 2 s) | reject (answers 500 to /add) | down (no app at all)
const appMode = opt("--app-mode", "accept");
const settleMs = Number(opt("--settle", opt("--app-mode", "accept") === "slow" ? "6000" : "3500"));

const sleep = ms => new Promise(r => setTimeout(r, ms));

function itemsOf(add) {
    const b = add.body;
    if (Array.isArray(b)) return b;
    return b?.items ?? [];
}

function header(headers, name) {
    if (!headers) return null;
    const key = Object.keys(headers).find(k => k.toLowerCase() === name);
    return key ? headers[key] : null;
}

async function runBrowser(name, site, app) {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `abdm-e2e-${name}-`));
    const downloadDir = path.join(userDataDir, "downloads");
    fs.mkdirSync(downloadDir);
    const browser = await puppeteer.launch({
        executablePath: BROWSERS[name],
        headless: !headful,
        pipe: true,
        enableExtensions: noExtension ? false : [extensionDir],
        userDataDir,
        args: ["--no-first-run", "--no-default-browser-check", "--disable-features=DownloadBubble"],
    });
    const downloads = new Map(); // guid -> {url, name, state, time}
    try {
        const cdp = await browser.target().createCDPSession();
        await cdp.send("Browser.setDownloadBehavior", {behavior: "allow", downloadPath: downloadDir, eventsEnabled: true});
        cdp.on("Browser.downloadWillBegin", e => downloads.set(e.guid, {url: e.url, name: e.suggestedFilename, state: "started", time: Date.now()}));
        cdp.on("Browser.downloadProgress", e => {
            const d = downloads.get(e.guid);
            if (d && e.state !== "inProgress") d.state = e.state;
        });

        if (!noExtension) {
            const worker = await browser.waitForTarget(
                t => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"),
                {timeout: 15000},
            );
            console.log(`[${name}] extension worker: ${worker.url()}`);
            await sleep(2500); // let the extension boot and find the app
        }

        const results = [];
        for (const c of CASES) {
            if (only && !only.includes(c.id)) continue;
            const t0 = Date.now();
            const pagesBefore = (await browser.pages()).length;
            const page = await browser.newPage();
            await page.goto(`http://127.0.0.1:${site.port}/`, {waitUntil: "load"});
            await page.click(`#${c.id}`);
            // the browser needs about 10 s for this file when the app does not take it
            await sleep(c.id === "throttled" && ["reject", "down"].includes(appMode) ? Math.max(settleMs, 14000) : settleMs);

            const sent = app ? app.adds.filter(a => a.time >= t0).flatMap(itemsOf) : [];
            const match = c.expectUrl ? sent.find(i => (i.link || "").includes(c.expectUrl)) : sent[0];
            const browserDls = [...downloads.values()].filter(d => d.time >= t0);
            const browserState = browserDls.length ? browserDls.map(d => d.state).join("+") : "none";
            const pagesAfter = (await browser.pages()).length;
            const finalUrl = page.isClosed() ? "(closed)" : page.url();
            const openedInTab = !!c.expectUrl && finalUrl.includes(c.expectUrl);
            // files the browser left in its download folder for this case (partial .crdownload included)
            const leftoverFiles = fs.readdirSync(downloadDir)
                .filter(f => fs.statSync(path.join(downloadDir, f)).mtimeMs >= t0 - 50);

            let headersOk = null;
            if (match && c.expectHeader) {
                const v = header(match.headers, c.expectHeader[0]);
                headersOk = !!v && v.includes(c.expectHeader[1]);
            }
            const captured = !!match;
            // a small file can complete before the extension pauses it; what counts is whether its copy stays
            const completed = browserDls.some(d => d.state === "completed");
            const browserKept = completed && leftoverFiles.length > 0;
            let verdict;
            if (appMode === "reject" || appMode === "down") {
                // the app can't take it: the browser must download the file itself
                verdict = browserKept ? "FALLBACK OK" : openedInTab ? "OPENED IN TAB" : "LOST";
            } else if (captured && browserKept) verdict = "DOUBLE";
            else if (captured && openedInTab) verdict = "DOUBLE (OPENED IN TAB)";
            else if (captured) verdict = headersOk === false ? "HEADERS-MISSING" : completed ? "OK (copy removed)" : "OK";
            else if (!captured && browserKept) verdict = c.expectUrl ? "MISSED" : "BROWSER (expected)";
            else verdict = "LOST";
            results.push({
                id: c.id, title: c.title, captured, sentLink: match?.link ?? null,
                browser: browserState, headersOk, leftoverTabs: Math.max(0, pagesAfter - pagesBefore - 1),
                leftoverFiles, finalUrl, verdict,
            });
            console.log(`[${name}] ${c.id.padEnd(14)} ${verdict.padEnd(18)} captured=${captured} browser=${browserState}${headersOk === null ? "" : " headers=" + headersOk} files=[${leftoverFiles.join(",")}]`);
            for (const p of await browser.pages()) if (p !== page) await p.close().catch(() => {});
            await page.close().catch(() => {});
        }
        return results;
    } finally {
        await browser.close().catch(() => {});
        fs.rmSync(userDataDir, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
    }
}

function toMarkdown(name, results) {
    const rows = results.map(r =>
        `| ${r.id} | ${r.title.replace(/\|/g, "\\|")} | ${r.verdict} | ${r.captured ? "yes" : "no"} | ${r.browser} | ${r.headersOk === null ? "-" : r.headersOk ? "yes" : "no"} | ${r.leftoverTabs} | ${r.leftoverFiles.join(", ") || "-"} |`);
    return [`### ${name}`, "", "| Case | What | Verdict | Sent to app | Browser's own download | Headers ok | Leftover tabs | Files left by browser |", "|---|---|---|---|---|---|---|---|", ...rows, ""].join("\n");
}

if (!fs.existsSync(path.join(extensionDir, "manifest.json"))) {
    console.error(`build the extension first: npm run build:chrome (missing ${extensionDir})`);
    process.exit(2);
}
const site = await startSite(0);
const app = realApp || appMode === "down" ? null : await startMockApp(15151, {accept: appMode !== "reject", delayMs: appMode === "slow" ? 2000 : 0});
console.log(`site on ${site.port}, ${realApp ? "using the REAL app on 15151" : "mock app on 15151"}`);
const out = [];
const all = {};
try {
    for (const name of which === "all" ? Object.keys(BROWSERS) : [which]) {
        const results = await runBrowser(name, site, app);
        all[name] = results;
        out.push(toMarkdown(name, results));
    }
} finally {
    site.server.close();
    app?.server.close();
}
fs.mkdirSync(path.join(here, "results"), {recursive: true});
const tag = noExtension ? "control" : appMode !== "accept" ? `app-${appMode}` : "latest";
fs.writeFileSync(path.join(here, "results", `${tag}.md`), out.join("\n"));
fs.writeFileSync(path.join(here, "results", `${tag}.json`), JSON.stringify(all, null, 2));
console.log(`\nwritten e2e/results/${tag}.md`);
