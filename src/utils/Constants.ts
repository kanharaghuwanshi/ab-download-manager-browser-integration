// MyIDM: links go to our fork; packageName (native messaging host) stays the same as upstream AB
const website = "https://github.com/kanharaghuwanshi/ab-download-manager"
export default {
    packageName: "com.abdownloadmanager",
    defaultPort: 15151,
    website: website,
    downloadAppUrl: `${website}/releases`,
    repository: "https://github.com/kanharaghuwanshi/ab-download-manager",
    authHeaderName: "X-Api-Key"
}
