// MyIDM: packs dist/chrome into two zips in dist/packages (run after `npm run build:chrome`):
//  - MyIDM-Browser-Integration-<version>-chrome.zip  for "Load unpacked" (keeps the manifest "key", fixed id)
//  - MyIDM-Browser-Integration-<version>-store.zip   for Chrome Web Store / Edge Add-ons (stores refuse a "key")
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist", "chrome");
const manifest = JSON.parse(fs.readFileSync(path.join(dist, "manifest.json"), "utf8"));
const out = path.join(root, "dist", "packages");
fs.mkdirSync(out, {recursive: true});
const base = `MyIDM-Browser-Integration-${manifest.version}`;

function zipDir(dir, file) {
    fs.rmSync(file, {force: true});
    // bsdtar (Windows 10+, macOS) writes a zip with -a when the name ends in .zip
    const tar = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:/Windows", "System32", "tar.exe") : "tar";
    // entries at the zip root (no "./" prefix), as the stores expect
    execFileSync(tar, ["-a", "-c", "-f", file, "-C", dir, ...fs.readdirSync(dir)], {stdio: "inherit"});
    console.log("written", file, fs.statSync(file).size, "bytes");
}

zipDir(dist, path.join(out, `${base}-chrome.zip`));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "myidm-store-"));
fs.cpSync(dist, tmp, {recursive: true});
const storeManifest = {...manifest};
delete storeManifest.key;
fs.writeFileSync(path.join(tmp, "manifest.json"), JSON.stringify(storeManifest, null, 2));
zipDir(tmp, path.join(out, `${base}-store.zip`));
fs.rmSync(tmp, {recursive: true, force: true});
