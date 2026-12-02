// MyIDM e2e: local test site + mock AB Download Manager app.
//
// Test site (http://127.0.0.1:<sitePort>) serves one page with every kind of download a browser can start.
// Mock app (http://127.0.0.1:<appPort>, default 15151 like the real app) records what the extension sends.
// Neither needs the internet. Run `node servers.mjs` alone to click through the page by hand.
import http from "node:http";
import crypto from "node:crypto";

const FILE_SIZE = 256 * 1024;

function fileBytes(name) {
    // deterministic content per name
    const seed = crypto.createHash("sha256").update(name).digest();
    const out = Buffer.alloc(FILE_SIZE);
    for (let i = 0; i < FILE_SIZE; i += seed.length) seed.copy(out, i);
    return out;
}

/** Every case: id, description, how to trigger it on the page, and the URL the app should receive. */
export const CASES = [
    {id: "plain", title: "Plain link to .zip", html: `<a id="plain" href="/files/plain.zip">plain.zip</a>`, expectUrl: "/files/plain.zip"},
    {id: "redirect", title: "Link that 302-redirects to the file", html: `<a id="redirect" href="/redirect/redirected.zip">redirect</a>`, expectUrl: "/files/redirected.zip"},
    {id: "disposition", title: "No extension in URL, name from Content-Disposition", html: `<a id="disposition" href="/dl?id=7">dl?id=7</a>`, expectUrl: "/dl?id=7"},
    {id: "a-download", title: "<a download> attribute", html: `<a id="a-download" href="/files/attr.zip" download>attr.zip</a>`, expectUrl: "/files/attr.zip"},
    {id: "js-location", title: "JS sets location.href", html: `<button id="js-location" onclick="location.href='/files/jsloc.zip'">location.href</button>`, expectUrl: "/files/jsloc.zip"},
    {id: "js-click", title: "JS creates <a download> and clicks it", html: `<button id="js-click" onclick="const a=document.createElement('a');a.href='/files/jsclick.zip';a.download='';document.body.appendChild(a);a.click();a.remove()">js click</button>`, expectUrl: "/files/jsclick.zip"},
    {id: "new-tab", title: "target=_blank link (new tab)", html: `<a id="new-tab" href="/files/newtab.zip" target="_blank">new tab</a>`, expectUrl: "/files/newtab.zip"},
    {id: "iframe", title: "Download started inside an iframe", html: `<button id="iframe" onclick="const f=document.createElement('iframe');f.style.display='none';f.src='/files/iframe.zip';document.body.appendChild(f)">iframe</button>`, expectUrl: "/files/iframe.zip"},
    {id: "post-form", title: "POST form that returns an attachment", html: `<form method="post" action="/post-download"><input type="hidden" name="file" value="post.zip"><button id="post-form">POST form</button></form>`, expectUrl: null},
    {id: "blob", title: "blob: URL (generated in page)", html: `<button id="blob" onclick="const u=window.URL.createObjectURL(new Blob(['hello blob'],{type:'application/zip'}));const a=document.createElement('a');a.href=u;a.download='blob.zip';document.body.appendChild(a);a.click();setTimeout(()=>{a.remove();window.URL.revokeObjectURL(u)},10000)">blob</button>`, expectUrl: null},
    {id: "data", title: "data: URL", html: `<a id="data" href="data:application/zip;base64,aGVsbG8=" download="data.zip">data</a>`, expectUrl: null},
    {id: "cookie", title: "Cookie-protected file (needs session cookie)", html: `<a id="cookie" href="/protected/cookie.zip">cookie.zip</a>`, expectUrl: "/protected/cookie.zip", expectHeader: ["cookie", "session=abc123"]},
    {id: "referer", title: "Referer-protected file", html: `<a id="referer" href="/referer/ref.zip">ref.zip</a>`, expectUrl: "/referer/ref.zip", expectHeader: ["referer", "/"]},
    {id: "unregistered", title: "Unregistered extension (.xyz)", html: `<a id="unregistered" href="/files/data.xyz">data.xyz</a>`, expectUrl: "/files/data.xyz"},
    {id: "octet-noext", title: "application/octet-stream, no name anywhere", html: `<a id="octet-noext" href="/stream/123456">stream/123456</a>`, expectUrl: "/stream/123456"},
    {id: "cross-origin", title: "Cross-origin link (localhost vs 127.0.0.1)", html: (site) => `<a id="cross-origin" href="http://localhost:${site}/files/cross.zip">cross.zip</a>`, expectUrl: "/files/cross.zip"},
    {id: "tiny", title: "Tiny file (1 KB) that finishes instantly", html: `<a id="tiny" href="/tiny/tiny.zip">tiny.zip</a>`, expectUrl: "/tiny/tiny.zip"},
    {id: "cross-redirect", title: "Redirect to another origin (like GitHub -> CDN)", html: (site) => `<a id="cross-redirect" href="/xredirect/cdn.zip">cross redirect</a>`, expectUrl: "/files/cdn.zip"},
    {id: "throttled", title: "Slow 6 MB file (still running when the app answers)", html: `<a id="throttled" href="/throttled/slow.zip">slow.zip</a>`, expectUrl: "/throttled/slow.zip"},
    {id: "large-mp4", title: "Video file link (.mp4)", html: `<a id="large-mp4" href="/files/movie.mp4">movie.mp4</a>`, expectUrl: "/files/movie.mp4"},
];

function page(sitePort) {
    const items = CASES.map(c => {
        const h = typeof c.html === "function" ? c.html(sitePort) : c.html;
        return `<li><b>${c.id}</b> — ${c.title.replace(/</g, "&lt;")}<br>${h}</li>`;
    }).join("\n");
    return `<!doctype html><html><head><meta charset="utf-8"><title>ABDM capture test page</title></head>
<body><h1>ABDM capture test page</h1><ol>${items}</ol>
<script>document.cookie = "session=abc123; path=/";</script></body></html>`;
}

function sendFile(res, name, contentType, extraHeaders = {}) {
    const body = fileBytes(name);
    res.writeHead(200, {
        "Content-Type": contentType,
        "Content-Length": body.length,
        "Accept-Ranges": "bytes",
        ...extraHeaders,
    });
    res.end(body);
}

export function startSite(port = 0) {
    const hits = [];
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, "http://x");
        hits.push({method: req.method, path: url.pathname + url.search, headers: req.headers, time: Date.now()});
        const p = url.pathname;
        if (p === "/" || p === "/index.html") {
            res.writeHead(200, {"Content-Type": "text/html; charset=utf-8"});
            return res.end(page(server.address().port));
        }
        if (p.startsWith("/redirect/")) {
            res.writeHead(302, {Location: "/files/" + p.substring("/redirect/".length)});
            return res.end();
        }
        if (p === "/dl") return sendFile(res, "dl", "application/octet-stream", {"Content-Disposition": 'attachment; filename="report.pdf"'});
        if (p === "/post-download" && req.method === "POST") {
            return sendFile(res, "post", "application/zip", {"Content-Disposition": 'attachment; filename="post.zip"'});
        }
        if (p.startsWith("/protected/")) {
            if (!(req.headers.cookie || "").includes("session=abc123")) {
                res.writeHead(403, {"Content-Type": "text/plain"});
                return res.end("forbidden: no session cookie");
            }
            return sendFile(res, p, "application/zip");
        }
        if (p.startsWith("/referer/")) {
            if (!(req.headers.referer || "").includes("127.0.0.1")) {
                res.writeHead(403, {"Content-Type": "text/plain"});
                return res.end("forbidden: bad referer");
            }
            return sendFile(res, p, "application/zip");
        }
        if (p.startsWith("/xredirect/")) {
            res.writeHead(302, {Location: `http://localhost:${server.address().port}/files/` + p.substring("/xredirect/".length)});
            return res.end();
        }
        if (p.startsWith("/throttled/")) {
            const chunk = Buffer.alloc(64 * 1024, 9), total = 96; // 6 MB at about 640 KB/s
            res.writeHead(200, {"Content-Type": "application/zip", "Content-Length": chunk.length * total});
            let sent = 0;
            const timer = setInterval(() => {
                if (res.destroyed || sent === total) {
                    clearInterval(timer);
                    return res.end();
                }
                res.write(chunk);
                sent++;
            }, 100);
            return;
        }
        if (p.startsWith("/tiny/")) {
            const body = Buffer.alloc(1024, 7);
            res.writeHead(200, {"Content-Type": "application/zip", "Content-Length": body.length});
            return res.end(body);
        }
        if (p.startsWith("/stream/")) return sendFile(res, p, "application/octet-stream");
        if (p.startsWith("/files/")) {
            const type = p.endsWith(".mp4") ? "video/mp4" : p.endsWith(".xyz") ? "application/octet-stream" : "application/zip";
            return sendFile(res, p, type);
        }
        res.writeHead(404);
        res.end();
    });
    return new Promise(resolve => server.listen(port, "127.0.0.1", () => resolve({server, hits, port: server.address().port})));
}

/** Mock of the AB Download Manager integration server (POST /ping, POST /add, GET /queues). */
export function startMockApp(port = 15151, {accept = true, delayMs = 0} = {}) {
    const adds = [];
    const state = {accept};
    const server = http.createServer((req, res) => {
        let body = "";
        req.on("data", c => body += c);
        req.on("end", () => {
            if (req.url === "/ping") {
                res.writeHead(200);
                return res.end("pong");
            }
            if (req.url === "/queues") {
                res.writeHead(200, {"Content-Type": "application/json"});
                return res.end(JSON.stringify([{id: 0, name: "Main"}]));
            }
            if (req.url === "/add") {
                let parsed = null;
                try { parsed = JSON.parse(body); } catch { /* keep null */ }
                adds.push({time: Date.now(), body: parsed});
                if (!state.accept) {
                    res.writeHead(500);
                    return res.end("not accepting");
                }
                return setTimeout(() => {
                    res.writeHead(200);
                    res.end("OK");
                }, delayMs);
            }
            res.writeHead(404);
            res.end();
        });
    });
    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve({server, adds, state, port}));
    });
}

// manual mode
if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
    const site = await startSite(18080);
    console.log(`test page: http://127.0.0.1:${site.port}/`);
    if (process.argv.includes("--mock-app")) {
        const app = await startMockApp();
        console.log(`mock app on ${app.port}`);
        setInterval(() => app.adds.splice(0).forEach(a => console.log("ADD", JSON.stringify(a.body))), 500);
    }
}
