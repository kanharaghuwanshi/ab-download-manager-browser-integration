// MyIDM e2e: checks native messaging between the built extension and the installed/distributable app.
// Needs the app's native messaging manifest to be registered (run the packaged MyIDM.exe once).
// Usage: node nm-check.mjs [--browser chrome|edge|all]
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
// --extension <dir>: test another unpacked copy, e.g. the one installed with MyIDM (%LOCALAPPDATA%\MyIDM\extension\chrome)
const e = process.argv.indexOf("--extension");
const extensionDir = e >= 0 ? path.resolve(process.argv[e + 1]) : path.resolve(here, "..", "dist", "chrome");
const BROWSERS = {
    chrome: "C:/Program Files/Google/Chrome/Application/chrome.exe",
    edge: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
};
const i = process.argv.indexOf("--browser");
const which = i >= 0 ? process.argv[i + 1] : "all";

for (const name of which === "all" ? Object.keys(BROWSERS) : [which]) {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `abdm-nm-${name}-`));
    const browser = await puppeteer.launch({
        executablePath: BROWSERS[name], headless: true, pipe: true, enableExtensions: [extensionDir], userDataDir,
        args: ["--no-first-run", "--no-default-browser-check"],
    });
    try {
        const target = await browser.waitForTarget(
            t => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"), {timeout: 15000});
        const worker = await target.worker();
        const result = await worker.evaluate(() => new Promise(resolve => {
            const port = chrome.runtime.connectNative("com.abdownloadmanager");
            const id = "B_" + crypto.randomUUID();
            let done = false;
            const finish = v => { if (!done) { done = true; resolve(v); try { port.disconnect(); } catch {} } };
            port.onMessage.addListener(m => { if (m && m.id === id) finish({ok: !m.content?.isError, reply: m}); });
            port.onDisconnect.addListener(() => finish({ok: false, error: chrome.runtime.lastError?.message ?? "disconnected"}));
            port.postMessage({id, content: {action: "ping", isError: false, payload: "null"}});
            setTimeout(() => finish({ok: false, error: "no reply in 10 s"}), 10000);
        }));
        console.log(`[${name}] extension ${target.url().split("/")[2]} native messaging ping: ${JSON.stringify(result)}`);
    } finally {
        await browser.close().catch(() => {});
        fs.rmSync(userDataDir, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
    }
}
