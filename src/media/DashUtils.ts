// MyIDM: what the popup needs to know about a DASH manifest. The app parses it properly; a service worker has no XML
// parser and these few attributes can be read without one.

export type DashQuality = {
    // the app's name for this choice (DashRepresentation.key)
    variant: string,
    height?: number,
    width?: number,
    bandwidth?: number,
    frameRate?: number,
}

export type DashInfo = {
    qualities: DashQuality[],
    duration?: number,
}

export function isDashText(text: string) {
    return /<(?:[\w-]+:)?MPD[\s>]/.test(text.slice(0, 8192))
}

function attributes(tag: string): Record<string, string> {
    const result: Record<string, string> = {}
    for (const match of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
        result[match[1]] = (match[2] ?? match[3])
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&")
    }
    return result
}

function seconds(duration: string | undefined) {
    const match = /^P(?:(\d+)D)?T?(?:([\d.]+)H)?(?:([\d.]+)M)?(?:([\d.]+)S)?$/.exec(duration ?? "")
    if (!match) return undefined
    const [days, hours, minutes, secs] = match.slice(1).map(v => Number(v ?? 0))
    return days * 86400 + hours * 3600 + minutes * 60 + secs
}

function rate(value: string | undefined) {
    if (!value) return undefined
    const [a, b] = value.split("/").map(Number)
    return Math.round(a / (b || 1) * 100) / 100
}

/** null: nothing the app can download (live, DRM, several periods, no video) */
export function parseDash(text: string): DashInfo | null {
    const clean = text.replace(/<!--[\s\S]*?-->/g, "")
    const root = attributes(/<(?:[\w-]+:)?MPD\b[^>]*>/.exec(clean)?.[0] ?? "")
    if (root.type === "dynamic" && root.minimumUpdatePeriod !== undefined) return null
    if ((clean.match(/<(?:[\w-]+:)?Period\b/g) ?? []).length !== 1) return null
    const qualities: DashQuality[] = []
    for (const [setText] of clean.matchAll(/<(?:[\w-]+:)?AdaptationSet\b[\s\S]*?<\/(?:[\w-]+:)?AdaptationSet>/g)) {
        const set = attributes(/<[^>]*>/.exec(setText)![0])
        if (/trickmode/i.test(setText)) continue
        const [head, ...representations] = setText.split(/(?=<(?:[\w-]+:)?Representation\b)/)
        if (/<(?:[\w-]+:)?ContentProtection\b/.test(head)) continue
        for (const representationText of representations) {
            const representation = attributes(/<[^>]*>/.exec(representationText)![0])
            const get = (name: string) => representation[name] ?? set[name]
            const type = set.contentType ?? get("mimeType") ?? ""
            if (!type.startsWith("video") || !representation.id) continue
            if (/<(?:[\w-]+:)?ContentProtection\b/.test(representationText)) continue
            qualities.push({
                variant: "dash:" + representation.id,
                height: Number(get("height")) || undefined,
                width: Number(get("width")) || undefined,
                bandwidth: Number(representation.bandwidth) || undefined,
                frameRate: rate(get("frameRate")),
            })
        }
    }
    if (qualities.length === 0) return null
    return {qualities, duration: seconds(root.mediaPresentationDuration)}
}
