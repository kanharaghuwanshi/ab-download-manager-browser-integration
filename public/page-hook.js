// MyIDM: runs in the page itself (world MAIN, document_start). Watches what the page's player loads and passes the text
// of HLS/DASH playlists on: some links work only once, need a Referer, or are made by the page (blob:), so the extension
// can't load them again. It never changes a request or a response.
(() => {
    const MAX_SIZE = 2 * 1024 * 1024
    const MAX_PER_URL = 3
    const sent = new Map()

    const looksLikePlaylist = (url, type) =>
        /mpegurl|dash\+xml/i.test(type || "") || /\.(m3u8|mpd)([?#]|$)/i.test(url || "") || /^blob:/i.test(url || "")

    const isPlaylist = text =>
        /^﻿?\s*#EXTM3U/.test(text.slice(0, 100)) || /<(?:[\w-]+:)?MPD[\s>]/.test(text.slice(0, 8192))

    function report(url, text) {
        if (typeof text !== "string" || !url || text.length === 0 || text.length > MAX_SIZE || !isPlaylist(text)) return
        // live streams load the same link again and again
        const count = sent.get(url) || 0
        if (count >= MAX_PER_URL || sent.size > 200) return
        sent.set(url, count + 1)
        window.postMessage({__abdmPlaylist: {url: new URL(url, location.href).href, text}}, "*")
    }

    const originalFetch = window.fetch
    if (typeof originalFetch === "function") {
        window.fetch = new Proxy(originalFetch, {
            apply(target, self, args) {
                const promise = Reflect.apply(target, self, args)
                promise.then(response => {
                    if (!response || !response.ok) return
                    const url = response.url || String(args[0] && args[0].url || args[0])
                    if (!looksLikePlaylist(url, response.headers.get("content-type"))) return
                    if (Number(response.headers.get("content-length") || 0) > MAX_SIZE) return
                    return response.clone().text().then(text => report(url, text))
                }).catch(() => {})
                return promise
            },
        })
    }

    const xhr = window.XMLHttpRequest && window.XMLHttpRequest.prototype
    if (xhr && xhr.send) {
        xhr.send = new Proxy(xhr.send, {
            apply(target, self, args) {
                try {
                    self.addEventListener("load", () => {
                        try {
                            if (self.status >= 400) return
                            const url = self.responseURL
                            if (self.responseType === "" || self.responseType === "text") {
                                report(url, self.responseText)
                            } else if (looksLikePlaylist(url, self.getResponseHeader("content-type"))) {
                                if (self.responseType === "arraybuffer" && self.response && self.response.byteLength <= MAX_SIZE) {
                                    report(url, new TextDecoder().decode(self.response))
                                } else if (self.responseType === "document" && self.responseXML) {
                                    report(url, new XMLSerializer().serializeToString(self.responseXML))
                                }
                            }
                        } catch (e) {
                        }
                    }, {once: true})
                } catch (e) {
                }
                return Reflect.apply(target, self, args)
            },
        })
    }
})()
