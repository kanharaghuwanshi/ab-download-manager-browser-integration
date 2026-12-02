// MyIDM e2e: video detection (HLS) from a web page to the app.
// A page loads playlists like a player does; the extension must list the right choices, and clicking one must
// send the right request (mock app) or give a playable file (--real-app, needs ffmpeg/ffprobe on the PATH).
//
// Usage: node media-e2e.mjs [--browser chrome|edge] [--real-app [--pick 240p]] [--stream <public m3u8 url>]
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
const publicStream = opt("--stream", null);
const pick = opt("--pick", null);
const listDir = path.join(os.homedir(), ".abdm", "config", "download_db", "downloadlist");
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = false;
const check = (ok, text) => { console.log(`${ok ? "ok  " : "FAIL"} ${text}`); failed ||= !ok; };

// ---- local streams: master (2 qualities + separate audio, fMP4), AES-128 .ts without .m3u8 in the link
const work = fs.mkdtempSync(path.join(os.tmpdir(), "abdm-media-"));
const ff = (a, cwd = work) => execFileSync("ffmpeg", ["-y", "-nostdin", "-v", "error", ...a], {cwd});
ff(["-f", "lavfi", "-i", "testsrc2=size=320x240:rate=25:duration=8", "-f", "lavfi", "-i", "sine=duration=8", "-c:v", "libx264",
    "-preset", "ultrafast", "-g", "25", "-pix_fmt", "yuv420p", "-c:a", "aac", "src.mp4"]);
ff(["-i", "src.mp4", "-vf", "scale=160:120", "-c:v", "libx264", "-preset", "ultrafast", "-g", "25", "-c:a", "copy", "low.mp4"]);
ff(["-i", "low.mp4", "-i", "src.mp4", "-map", "0:v", "-map", "1:v", "-map", "1:a", "-c", "copy", "-f", "hls", "-hls_time", "1",
    "-hls_list_size", "0", "-hls_playlist_type", "vod", "-hls_segment_type", "fmp4", "-master_pl_name", "master.m3u8",
    "-var_stream_map", "v:0,agroup:aud,name:low v:1,agroup:aud,name:high a:0,agroup:aud,name:audio,default:yes",
    "-b:v:0", "100k", "-b:v:1", "400k", "-b:a:0", "64k", "-hls_segment_filename", "%v_%d.m4s",
    "-hls_fmp4_init_filename", "%v_init.mp4", "%v.m3u8"]);
fs.writeFileSync(path.join(work, "enc.key"), Buffer.alloc(16, 5));
fs.writeFileSync(path.join(work, "enc.info"), `enc.key\n${path.join(work, "enc.key")}\n`);
ff(["-i", "src.mp4", "-c", "copy", "-f", "hls", "-hls_time", "1", "-hls_list_size", "0", "-hls_playlist_type", "vod",
    "-hls_key_info_file", "enc.info", "enc.m3u8"]);

const site = http.createServer((req, res) => {
    const p = new URL(req.url, "http://x").pathname;
    if (p === "/") {
        const urls = publicStream ? [publicStream] : ["/master.m3u8", "/high.m3u8", "/audio.m3u8", "/api/play"];
        res.writeHead(200, {"Content-Type": "text/html", "Set-Cookie": "session=abc123; Path=/; HttpOnly"});
        return res.end(`<!doctype html><title>Media Test</title><body>player<script>
            addEventListener("load", () => setTimeout(async () => {
                for (const u of ${JSON.stringify(urls)}) { try { await (await fetch(u)).text() } catch (e) {} }
            }, 800))</script>`);
    }
    if (!(req.headers.cookie || "").includes("session=abc123")) { // like a site with a login
        res.writeHead(403);
        return res.end();
    }
    const file = path.join(work, path.basename(p === "/api/play" ? "enc.m3u8" : p));
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    const data = fs.readFileSync(file);
    res.writeHead(200, {"Content-Type": file.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "application/octet-stream", "Content-Length": data.length});
    res.end(data);
});
await new Promise(r => site.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${site.address().port}`;

const app = realApp ? null : await startMockApp(15151);
const readItems = () => fs.existsSync(listDir) ? fs.readdirSync(listDir).filter(f => /^\d+\.json$/.test(f))
    .map(f => { try { return JSON.parse(fs.readFileSync(path.join(listDir, f), "utf8")); } catch { return null; } }).filter(Boolean) : [];
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `abdm-media-${name}-`));
const browser = await puppeteer.launch({
    executablePath: BROWSERS[name], headless: true, pipe: true, enableExtensions: [path.resolve(here, "..", "dist", "chrome")],
    userDataDir, args: ["--no-first-run", "--no-default-browser-check"],
});
try {
    const target = await browser.waitForTarget(t => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"), {timeout: 15000});
    const worker = await target.worker();
    await worker.evaluate(() => chrome.storage.local.set({silentAddDownload: true, silentStartDownload: true}));
    await sleep(2500);
    const page = await browser.newPage();
    await page.goto(base + "/");
    await sleep(publicStream ? 12000 : 6000);
    const items = await page.$$eval(".abdm-media-item", els => els.map(e => e.innerText.replace(/\s+/g, " ").trim()));
    console.log(`[${name}] listed:`, JSON.stringify(items));

    const click = async index => page.$$eval(".abdm-media-item", (els, i) => els[i].click(), index);
    if (!publicStream) {
        check(items.length === 3, `3 choices: two qualities and the AES-128 stream (no extra audio entry), got ${items.length}`);
        check(items.some(i => i.includes("240p")) && items.some(i => i.includes("120p")), "qualities are shown by height");
    } else {
        check(items.length > 0, "the public stream is listed");
    }
    const toTest = publicStream || pick ? [Math.max(0, items.findIndex(i => pick && i.includes(pick)))] : items.map((_, i) => i);
    for (const index of toTest) {
        if (!items[index]) break;
        const before = new Set(readItems().map(i => i.id));
        const addsBefore = app?.adds.length;
        await click(index);
        if (app) {
            await sleep(1500);
            const item = app.adds.slice(addsBefore).flatMap(a => a.body?.items ?? [])[0];
            check(item?.type === "hls", `"${items[index]}" is sent as hls`);
            const isMaster = items[index].includes("0p");
            check(isMaster ? item.link === base + "/master.m3u8" && /(low|high)\.m3u8$/.test(item.selectedVariant || "")
                : item.link === base + "/api/play" && !item.selectedVariant, `link ${item?.link?.replace(base, "")} variant ${item?.selectedVariant?.replace(base, "")}`);
            const cookie = Object.entries(item?.headers ?? {}).find(([k]) => k.toLowerCase() === "cookie")?.[1];
            check((cookie || "").includes("session=abc123"), "the site's cookie is sent along");
            check((item?.suggestedName || "").endsWith(".mp4"), `name ${item?.suggestedName}`);
        } else {
            let item = null;
            const end = Date.now() + 10 * 60_000;
            while (Date.now() < end) {
                await sleep(1000);
                item = readItems().find(i => !before.has(i.id));
                if (item && ["Completed", "Error"].includes(item.status)) break;
            }
            check(item?.status === "Completed", `app finished "${items[index]}": ${item?.status}`);
            if (item?.status !== "Completed") continue;
            const file = path.join(item.folder, item.name);
            const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration,format_name:stream=codec_type,codec_name,height", "-of", "compact", file], {encoding: "utf8"});
            const decode = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-i", file, "-f", "null", "-"], {encoding: "utf8", maxBuffer: 1e8});
            console.log("     ", `${(fs.statSync(file).size / 1e6).toFixed(1)} MB`, probe.stdout.trim().replace(/\r?\n/g, " | "));
            check(/codec_type=video/.test(probe.stdout) && /codec_type=audio/.test(probe.stdout), "has video and audio");
            check(decode.stderr.trim() === "", `decodes without errors ${decode.stderr.trim().split("\n").slice(0, 2).join(" / ")}`);
            const listed = item.duration, actual = Number(/duration=([\d.]+)/.exec(probe.stdout)?.[1]);
            check(Math.abs(listed - actual) < Math.max(1, listed * 0.02), `duration ${actual} s, playlist says ${listed} s`);
            fs.rmSync(file);
        }
    }
} finally {
    await browser.close().catch(() => {});
    site.close();
    app?.server.close();
    for (const d of [userDataDir, work]) fs.rmSync(d, {recursive: true, force: true, maxRetries: 5, retryDelay: 500});
}
process.exitCode = failed ? 1 : 0;
