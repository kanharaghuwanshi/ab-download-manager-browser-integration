import {downloadActivePageWithYtDlp} from "~/ytdlp/YtDlp";
import {downloadFromPageButton} from "~/pagebuttons/PageButtonDownload";
import {initializeOptions} from "~/contextmenus/ContextMenus";
import * as backend from "~/backend/Backend"
import * as Backend from "~/backend/Backend"
import {redirectDownloadLinksToMe} from "~/linkgrabber/LinkGrabber";
import {onMessage} from "webext-bridge/background";
import {addDownload, getHeadersForUrls} from "~/background/actions";
import {keepListeningToEvents} from "~/utils/extension-api";
import {IS_MV3} from "~/utils/ManifestUtil";
import {MediaRegistry} from "~/media/MediaRegistry";
import {DownloadRequestItem} from "~/interfaces/DownloadRequestItem";
import {setHoldingKey} from "~/background/BackgroundSharedState";
import {DefinedCommands} from "~/message/Commands";
import {defineExtensionEntry} from "~/utils/DefineExtensionEntry";
import platformInfoProvider from "~/utils/platform/InitPlatformFromBackground";
import BackgroundEntryType from "~/utils/EntryPointTypes/background/BackgroundEntryType";

function receiveMessageFromContentScripts(mediaRegistry: MediaRegistry) {
    onMessage(DefinedCommands.ADD_DOWNLOAD, async (msg) => {
        return await addDownload(msg.data.map((item: DownloadRequestItem) => mediaRegistry.addPlaylists(msg.sender.tabId, item)))
    })
    onMessage(DefinedCommands.TEST_HTTP_PORT, async (msg) => {
        return await backend.httpPing(msg.data)
    })
    onMessage(DefinedCommands.TEST_NATIVE_MESSAGING, async (msg) => {
        return await backend.nativeMessagingPing()
    })
    onMessage(DefinedCommands.IS_APP_REACHABLE, async (msg) => {
        return await backend.isAppReachable()
    })
    onMessage(DefinedCommands.DOWNLOAD_PAGE_WITH_YTDLP, async () => {
        return await downloadActivePageWithYtDlp()
    })
    onMessage(DefinedCommands.PAGE_BUTTON_DOWNLOAD, async (msg) => {
        return await downloadFromPageButton(msg.data as unknown as DownloadRequestItem)
    })
    onMessage(DefinedCommands.SHOW_LOG, (msg) => {
        console.log(...msg.data)
    })
    onMessage(DefinedCommands.GET_HEADERS, async (msg) => {
        return await getHeadersForUrls(msg.data)
    })
    onMessage(DefinedCommands.SET_HOLDING_KEY, async (msg) => {
        setHoldingKey(msg.data)
    })
    onMessage(DefinedCommands.GET_PLATFORM, async () => {
        return await platformInfoProvider.getPlatformInfo()
    })
}

export default defineExtensionEntry()
    .withType(BackgroundEntryType)
    .withInit(async (ctx) => {
        const disposable = ctx.getDisposable()
        try {
            if (IS_MV3) {
                disposable.add(keepListeningToEvents())
            }
            await Backend.boot()
            disposable.add(initializeOptions())
            receiveMessageFromContentScripts(redirectDownloadLinksToMe())
            console.log("ab dm extension loaded successfully")
        } catch (e) {
            console.log("extension loading fail", e)
            throw e
        }
    })
