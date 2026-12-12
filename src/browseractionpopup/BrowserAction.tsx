import React, {ReactNode} from "react";
import "~/assets/css/styles.css"
import {BaseViewModel, useViewModel} from "~/base/BaseViewModel";
import {action, makeObservable, observable} from "mobx";
import {observer} from "mobx-react-lite"
import {run} from "~/utils/ScopeFunctions";
import * as Configs from "~/configs/Config";
import browser from "webextension-polyfill";
import {AppIcon} from "~/components/ReactIcons";
import {Settings, Video} from "lucide-react";
import {Badge} from "~/components/ui/badge";
import {Button} from "~/components/ui/button";
import {Separator} from "~/components/ui/separator";
import {Switch} from "~/components/ui/switch";
import {sendMessage} from "webext-bridge/popup";
import {DefinedCommands} from "~/message/Commands";
import {defineExtensionEntry} from "~/utils/DefineExtensionEntry";
import {createRoot} from "react-dom/client";
import BrowserActionEntryType from "~/utils/EntryPointTypes/BrowserAction/BrowserActionEntryType";

class BrowserActionViewModel extends BaseViewModel {
    private readonly keys: string[]

    constructor(initialStates: Configs.Config) {
        super();
        makeObservable(this)
        this.keys = Object.keys(initialStates)
        this.keys
            .forEach((k) => {
                // @ts-ignore
                this[k] = initialStates[k]
            })
    }

    protected setUp() {
        Configs.getOnChanged().subscribe((config) => {
            this.autoCaptureLinks = config.autoCaptureLinks
            this.popupEnabled = config.popupEnabled
            this.silentAddDownload = config.silentAddDownload
            this.pageDownloadButtons = config.pageDownloadButtons
        })
        run(async () => {
            const isAppReachable = await sendMessage(
                DefinedCommands.IS_APP_REACHABLE,
                undefined,
                "background",
            )
            this.setCanReachable(isAppReachable)
        })
    }

    @observable
    popupEnabled!: boolean
    @observable
    autoCaptureLinks!: boolean
    @observable
    silentAddDownload!: boolean
    // MyIDM (D-040)
    @observable
    pageDownloadButtons!: boolean

    @observable
    canReachable: boolean | null = null

    @action
    setCanReachable(value: boolean) {
        this.canReachable = value
    }

    setAutoCaptureLinks(value: boolean) {
        Configs.setConfigItem("autoCaptureLinks", value)
    }

    setPopupEnabled(value: boolean) {
        Configs.setConfigItem("popupEnabled", value)
    }

    setPageDownloadButtons(value: boolean) {
        Configs.setConfigItem("pageDownloadButtons", value)
    }

    setSilentAddDownload(value: boolean) {
        Configs.setConfigItem("silentAddDownload", value)
    }

}


function Header(
    props: {
        canReachable: boolean | null
    }
) {
    const reachable = props.canReachable
    return <div className="flex items-center gap-3 px-3 py-3">
        <AppIcon className="h-7 w-7 shrink-0"/>
        <span className="flex-1 text-sm font-semibold">{browser.i18n.getMessage("browser_action_popup_title")}</span>
        <Badge variant={reachable === null ? "secondary" : reachable ? "success" : "destructive"}>
            <span className="h-1.5 w-1.5 rounded-full bg-current"/>
            {
                reachable === null
                    ? `${browser.i18n.getMessage("connection_checking")}...`
                    : browser.i18n.getMessage(reachable ? "connection_connected" : "connection_not_connected")
            }
        </Badge>
    </div>
}

const BrowserActionUi: React.FC<{
    vm: BrowserActionViewModel
}> = observer((props) => {
    const vm = useViewModel(() => props.vm)
    return <div className="m-auto w-[21rem] select-none bg-background">
        <Header canReachable={vm.canReachable}/>
        <Separator/>
        <div className="p-1">
            <ToggleRow title="config_auto_capture_links" value={vm.autoCaptureLinks}
                       toggle={(v) => vm.setAutoCaptureLinks(v)}/>
            <ToggleRow title="config_show_popups" value={vm.popupEnabled} toggle={(v) => vm.setPopupEnabled(v)}/>
            {/* MyIDM (D-040) */}
            <ToggleRow title="config_page_download_buttons" value={vm.pageDownloadButtons}
                       toggle={(v) => vm.setPageDownloadButtons(v)} testId="page-buttons-toggle"/>
            <ToggleRow title="config_silent_add_download" value={vm.silentAddDownload}
                       toggle={(v) => vm.setSilentAddDownload(v)}/>
        </div>
        <Separator/>
        <div className="flex flex-col p-1">
            {/* MyIDM */}
            <ActionRow
                icon={<Video/>}
                testId="ytdlp"
                title="browser_action_download_with_ytdlp"
                onClick={async () => {
                    await sendMessage(DefinedCommands.DOWNLOAD_PAGE_WITH_YTDLP, null, "background")
                    window.close()
                }}
            />
            <ActionRow
                icon={<Settings/>}
                title="browser_action_more_settings"
                onClick={() => browser.runtime.openOptionsPage()}
            />
        </div>
    </div>
})

/** a click anywhere on the row changes the switch */
function ToggleRow(
    props: {
        title: string,
        value: boolean,
        toggle: (v: boolean) => void,
        testId?: string,
    }
) {
    return <label
        className="flex min-h-[2.25rem] cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-accent">
        <span className="flex-1">{browser.i18n.getMessage(props.title)}</span>
        <Switch checked={props.value} onCheckedChange={props.toggle} data-testid={props.testId}/>
    </label>
}

function ActionRow(
    props: {
        icon: ReactNode,
        title: string,
        onClick: () => void,
        testId?: string,
    }
) {
    return <Button variant="ghost" onClick={props.onClick} data-testid={props.testId}
                   className="h-9 w-full justify-start px-2 font-normal [&_svg]:text-muted-foreground">
        {props.icon}
        {browser.i18n.getMessage(props.title)}
    </Button>
}


export default defineExtensionEntry()
    .withType(BrowserActionEntryType)
    .withInit(async (context) => {
        const vm = new BrowserActionViewModel(context.getLatestConfig())
        const container = document.getElementById("app")!
        createRoot(container).render(
            <BrowserActionUi vm={vm}/>,
        )
    })
