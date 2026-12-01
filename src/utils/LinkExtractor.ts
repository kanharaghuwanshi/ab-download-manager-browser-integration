import {DownloadRequestItem} from "~/interfaces/DownloadRequestItem";

export function getLinksFromSelection(selection:Selection): Array<DownloadRequestItem> {
    const items: Set<DownloadRequestItem> = new Set()
    const downloadPage = document.location.href
    for (let i = 0; i < selection.rangeCount; i++) {
        const node = selection.getRangeAt(i).commonAncestorContainer
        if (!isElementNode(node)) {
            continue
        }
        for (const linkNode of node.querySelectorAll("a")){
            if (!selection.containsNode(linkNode,true)){
                continue
            }
            if (!linkNode.href){
                continue
            }
            if (linkNode.href) {
                items.add({
                    link: linkNode.href,
                    headers: null,
                    description: linkNode.innerText,
                    downloadPage: downloadPage,
                    suggestedName: null,
                    type: "http"
                })
            }
        }
    }
    return [...items]
}

/** MyIDM: every http(s) link of the page, without duplicates and without links back to this same page. */
export function getAllLinksInPage(): Array<DownloadRequestItem> {
    const items = new Map<string, DownloadRequestItem>()
    const downloadPage = document.location.href
    const pageWithoutHash = downloadPage.split("#")[0]
    for (const linkNode of document.querySelectorAll("a[href]")) {
        const href = (linkNode as HTMLAnchorElement).href
        if (!href || !/^https?:/i.test(href)) {
            continue
        }
        const withoutHash = href.split("#")[0]
        if (withoutHash === pageWithoutHash || items.has(withoutHash)) {
            continue
        }
        items.set(withoutHash, {
            link: withoutHash,
            headers: null,
            description: (linkNode as HTMLElement).innerText,
            downloadPage: downloadPage,
            suggestedName: null,
            type: "http"
        })
    }
    return [...items.values()]
}

function isElementNode(node: Node): node is Element {
    return node.nodeType === Node.ELEMENT_NODE
}
