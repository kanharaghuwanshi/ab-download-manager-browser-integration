import React, {ReactNode, useEffect, useMemo, useState} from "react";
import "~/assets/css/styles.css"
import {EventAwareViewModel, useViewModel} from "~/base/BaseViewModel";
import {makeObservable, observable} from "mobx";
import {observer} from "mobx-react-lite"
import {run} from "~/utils/ScopeFunctions";
import * as Configs from "~/configs/Config";
import {Config, configKeys, getDefaultConfig} from "~/configs/Config";
import {constraintIn} from "~/utils/NumberUtils";
import {AppIcon} from "~/components/ReactIcons";
import {Badge} from "~/components/ui/badge";
import {Button} from "~/components/ui/button";
import {Card} from "~/components/ui/card";
import {Input, inputStyles} from "~/components/ui/input";
import {Label} from "~/components/ui/label";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "~/components/ui/select";
import {Switch} from "~/components/ui/switch";
import {cn} from "~/lib/utils";
import {sendMessage} from "webext-bridge/options"
import {arrayEquals} from "~/utils/ArrayUtils";
import browser from "webextension-polyfill";
import Constants from "~/utils/Constants";
import {isBlank} from "~/utils/StringUtils";
import AutoGrowingTextarea from "~/optionsui/AutoGrowingTextarea";
import {DefinedCommands} from "~/message/Commands";
import {Nullable, WithSetters} from "~/utils/Types";
import {defineExtensionEntry} from "~/utils/DefineExtensionEntry";
import {createRoot} from "react-dom/client";
import OptionUiEntryType from "~/utils/EntryPointTypes/OptionUi/OptionUiEntryType";
import {isModifierKey, normalizeShortcut, parseShortcut} from "~/utils/Shortcut";
import {isMac} from "~/utils/platform/Platform";

class ToolsViewModelEvent {
}

class PortTestResult extends ToolsViewModelEvent {
    constructor(
        public port: number,
        public isSuccess: boolean,
        public message: Nullable<string> = null
    ) {
        super();
    }
}

type ConfigsWithSomeSetters = Omit<WithSetters<Configs.Config>,
    | "setAllowPassDownloadIfAppNotRespond"
    | "setCloseNewTabIfItWasCaptured"
    | "setBypassShortcut"
>

class ToolsViewModel extends EventAwareViewModel<ToolsViewModelEvent> implements ConfigsWithSomeSetters {

    constructor(initialStates: Configs.Config) {
        super();
        makeObservable(this)
        configKeys.forEach((k) => {
            this.setConfigItem(k, initialStates[k])
        })
    }

    readonly defaultConfig = getDefaultConfig();

    private setConfigItem<K extends keyof Config>(key: K, value: Config[K]) {
        (this as Config)[key] = value
    }

    protected setUp() {
        Configs.getOnChanged().subscribe((config) => {
            configKeys.forEach((k) => {
                this.setConfigItem(k, config[k])
            })
        })
        this.testNativeMessaging()
    }

    @observable
    popupEnabled!: boolean

    @observable
    contextMenuEnabled!: boolean

    @observable
    autoCaptureLinks!: boolean

    @observable
    captureAllBrowserDownloads!: boolean

    // MyIDM (D-040)
    @observable
    pageDownloadButtons!: boolean

    @observable
    silentAddDownload!: boolean
    @observable
    silentStartDownload!: boolean

    @observable
    port!: number

    @observable
    apiKey!: string

    @observable
    sendHeaders!: boolean

    @observable
    registeredFileTypes!: string[]

    @observable
    blacklistedUrls!: string[]

    @observable
    allowPassDownloadIfAppNotRespond!: boolean

    @observable
    closeNewTabIfItWasCaptured!: boolean

    @observable
    captureFileSizeMinimumKb!: number

    @observable
    bypassShortcut!: string

    setAutoCaptureLinks(value: boolean) {
        Configs.setConfigItem("autoCaptureLinks", value)
    }

    setCaptureAllBrowserDownloads(value: boolean) {
        Configs.setConfigItem("captureAllBrowserDownloads", value)
    }

    setPageDownloadButtons(value: boolean) {
        Configs.setConfigItem("pageDownloadButtons", value)
    }

    setRegisteredFileTypes(types: string[]) {
        Configs.setConfigItem("registeredFileTypes", [...new Set(types)])
    }

    setBlacklistedUrls(blacklistedUrls: string[]) {
        Configs.setConfigItem("blacklistedUrls", [...new Set(blacklistedUrls)])
    }

    setCaptureFileSizeMinimumKb(value: number) {
        Configs.setConfigItem("captureFileSizeMinimumKb", value)
    }

    setShortCut(value: string) {
        Configs.setConfigItem("bypassShortcut", value)
    }

    setPopupEnabled(value: boolean) {
        Configs.setConfigItem("popupEnabled", value)
    }

    setContextMenuEnabled(value: boolean) {
        Configs.setConfigItem("contextMenuEnabled", value)
    }

    setSilentAddDownload(value: boolean) {
        Configs.setConfigItem("silentAddDownload", value)
    }

    setSilentStartDownload(value: boolean) {
        Configs.setConfigItem("silentStartDownload", value)
    }

    setPort(value: number) {
        Configs.setConfigItem("port", value)
    }

    setApiKey(value: string) {
        Configs.setConfigItem("apiKey", value)
    }

    setSendHeaders(value: boolean) {
        Configs.setConfigItem("sendHeaders", value)
    }

    @observable
    nativeMessagingAvailable: boolean | null = null

    testNativeMessaging() {
        run(async () => {
            const result = await sendMessage(DefinedCommands.TEST_NATIVE_MESSAGING, undefined, "background")
            if (typeof result === "boolean") {
                this.nativeMessagingAvailable = result
            } else {
                console.log("there is no valid result for ping")
            }
        })
    }

    testHttpPort() {
        run(async () => {
            const port = this.port
            const result = await sendMessage(DefinedCommands.TEST_HTTP_PORT, port, "background")
            if (typeof result === "boolean") {
                this.onEvent(new PortTestResult(
                    port, result
                ))
            } else {
                console.log("there is no valid result for ping")
            }
        })
    }

}


const App: React.FC<{
    vm: ToolsViewModel
}> = observer((props) => {
    const vm = useViewModel(() => props.vm)
    const [portTest, setPortTest] = useState<PortTestResult | null>(null)
    useEffect(() => {
        const listener = (event: ToolsViewModelEvent) => {
            if (event instanceof PortTestResult) {
                setPortTest(event)
            }
        }
        vm.addEventListener(listener)
        return () => vm.removeEventListener(listener)
    });
    return <div className="mx-auto w-full min-w-[24rem] max-w-2xl px-4 py-6">
        <Header/>
        <SettingsSection vm={vm} portTest={portTest}/>
        <Footer/>
    </div>
})

function Header() {
    return <div className="mb-5 flex items-center gap-3">
        <AppIcon className="h-9 w-9"/>
        <div>
            <h1 className="text-lg font-semibold leading-tight">{browser.i18n.getMessage("option_ui_title")}</h1>
            <p className="text-muted-foreground">{browser.i18n.getMessage("settings")}</p>
        </div>
    </div>
}

function Footer() {
    return <div className="mt-6 flex flex-col items-center gap-3 text-center text-muted-foreground">
        <span>
            {browser.i18n.getMessage("note_about_app_must_be_installed_first")}
            {" "}<Link href={Constants.downloadAppUrl}>{browser.i18n.getMessage("download_abdm_app")}</Link>
        </span>
        <span>❤️ {browser.i18n.getMessage("support_by_rating")}</span>
        <div className="flex flex-wrap justify-center gap-4">
            <Link href={Constants.website}>{browser.i18n.getMessage("project_website")}</Link>
            <Link href={Constants.repository}>{browser.i18n.getMessage("project_source_code")}</Link>
        </div>
    </div>
}

function Link(props: { href: string, children: ReactNode }) {
    return <Button asChild variant="link" size="inline" className="text-sm">
        <a target="_blank" href={props.href}>{props.children}</a>
    </Button>
}

const SettingsSection: React.FC<{ vm: ToolsViewModel, portTest: PortTestResult | null }> = observer((props) => {
    const vm = props.vm
    return <div className="space-y-4">
        <Section>
            <AutoCaptureSection
                value={vm.autoCaptureLinks}
                toggle={(v) => vm.setAutoCaptureLinks(v)}
                fileTypes={vm.registeredFileTypes}
                defaultFileTypes={vm.defaultConfig.registeredFileTypes}
                blacklistedUrls={vm.blacklistedUrls}
                defaultBlacklistedUrls={vm.defaultConfig.blacklistedUrls}
                setFileTypes={types => vm.setRegisteredFileTypes(types)}
                setBlacklistedUrls={urls => vm.setBlacklistedUrls(urls)}
                captureFileSizeMinimumKb={vm.captureFileSizeMinimumKb}
                setCaptureFileSizeMinimumKb={(v) => vm.setCaptureFileSizeMinimumKb(v)}
                bypassShortcut={vm.bypassShortcut}
                defaultBypassShortcut={vm.defaultConfig.bypassShortcut}
                setBypassShortcut={(v) => vm.setShortCut(v)}
            />
            <CaptureAllBrowserDownloadsSection
                value={vm.captureAllBrowserDownloads}
                toggle={(v) => vm.setCaptureAllBrowserDownloads(v)}
            />
        </Section>
        <Section>
            <PageDownloadButtonsSection
                value={vm.pageDownloadButtons}
                toggle={(v) => vm.setPageDownloadButtons(v)}
            />
            <ShowPopupSection value={vm.popupEnabled} toggle={(v) => vm.setPopupEnabled(v)}/>
            <ContextMenuEnabledSection value={vm.contextMenuEnabled} toggle={(v) => vm.setContextMenuEnabled(v)}/>
            <SilentDownloadSection
                silentAddEnabled={vm.silentAddDownload}
                setSilentAddEnabled={(v) => vm.setSilentAddDownload(v)}
                silentStartEnabled={vm.silentStartDownload}
                setSilentStartEnabled={(v) => vm.setSilentStartDownload(v)}
            />
        </Section>
        <Section>
            <NativeMessagingSection
                isNativeMessagingAvailable={vm.nativeMessagingAvailable}
            />
            <HttpApiSection
                port={vm.port}
                setPort={(p) => vm.setPort(p)}
                apiKey={vm.apiKey}
                setApiKey={(p) => vm.setApiKey(p)}
                onRequestTestPort={() => vm.testHttpPort()}
                testResult={props.portTest}
            />
            <SendCookiesSection enabled={vm.sendHeaders} toggle={(v) => vm.setSendHeaders(v)}/>
        </Section>
    </div>
})

function Section(props: { children: ReactNode }) {
    return <Card className="divide-y">{props.children}</Card>
}

function OptionItem(
    props: {
        title: string,
        toggle?: ReactNode,
        description: ReactNode,
        enabled?: boolean,
        className?: string,
        children?: ReactNode,
    }
) {
    const enabled = props.enabled ?? true
    return <div className={cn("px-4 py-3", !enabled && "cursor-not-allowed opacity-50", props.className)}>
        <div className="flex items-center gap-6">
            <div className="min-w-0 flex-1">
                <div className="font-medium">{props.title}</div>
                <div className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{props.description}</div>
            </div>
            {props.toggle}
        </div>
        {props.children}
    </div>
}

function ToggleItem(
    props: {
        title: string,
        description: string,
        value: boolean,
        toggle: (v: boolean) => void,
        enabled?: boolean,
        className?: string,
        testId?: string,
        children?: ReactNode,
    }
) {
    const title = browser.i18n.getMessage(props.title)
    return <OptionItem
        title={title}
        description={browser.i18n.getMessage(props.description)}
        enabled={props.enabled}
        className={props.className}
        toggle={
            <Switch checked={props.value} onCheckedChange={props.toggle} disabled={props.enabled === false}
                    aria-label={title} data-testid={props.testId}/>
        }
    >{props.children}</OptionItem>
}

function ResetButton(props: { onClick: () => void }) {
    return <Button variant="link" size="inline" onClick={props.onClick}>
        {browser.i18n.getMessage("reset_to_default")}
    </Button>
}

function Field(props: { label: string, hint?: string, children: ReactNode }) {
    return <div className="space-y-1.5">
        <Label>{props.label}</Label>
        {props.children}
        {props.hint && <p className="text-xs text-muted-foreground">{props.hint}</p>}
    </div>
}

function ShowPopupSection(
    props: {
        value: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <ToggleItem title="config_show_popups" description="config_show_popups_description"
                       value={props.value} toggle={props.toggle}/>
}

function CaptureAllBrowserDownloadsSection(
    props: {
        value: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <ToggleItem title="config_capture_all_browser_downloads" description="config_capture_all_browser_downloads_description"
                       value={props.value} toggle={props.toggle}/>
}

// MyIDM (D-040)
function PageDownloadButtonsSection(
    props: {
        value: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <ToggleItem title="config_page_download_buttons" description="config_page_download_buttons_description"
                       value={props.value} toggle={props.toggle} testId="page-download-buttons"/>
}

function ContextMenuEnabledSection(
    props: {
        value: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <ToggleItem title="config_context_menu" description="config_context_menu_description"
                       value={props.value} toggle={props.toggle}/>
}

function SilentDownloadSection(
    props: {
        silentAddEnabled: boolean,
        silentStartEnabled: boolean,
        setSilentAddEnabled: (v: boolean) => void,
        setSilentStartEnabled: (v: boolean) => void,
    }
) {
    return <>
        <ToggleItem
            title="config_silent_add_download"
            description="config_silent_add_download_description"
            value={props.silentAddEnabled}
            toggle={props.setSilentAddEnabled}
        />
        <ToggleItem
            className="ps-8"
            enabled={props.silentAddEnabled}
            title="config_silent_start_download"
            description="config_silent_start_download_description"
            value={props.silentStartEnabled}
            toggle={props.setSilentStartEnabled}
        />
    </>
}

function AutoCaptureSection(
    props: {
        value: boolean,
        toggle: (v: boolean) => void,
        fileTypes: string[]
        setFileTypes: (fileTypes: string[]) => void,
        defaultFileTypes: string[],

        blacklistedUrls: string[]
        setBlacklistedUrls: (urls: string[]) => void,
        defaultBlacklistedUrls: string[],
        captureFileSizeMinimumKb: number,
        setCaptureFileSizeMinimumKb: (n: number) => void,
        bypassShortcut: string,
        defaultBypassShortcut: string,
        setBypassShortcut: (s: string) => void,
    }
) {
    const [fileTypesString, setFileTypesString] = useState<string>(() => {
        return props.fileTypes.join(" ")
    })
    const canBeResetTypes = useMemo(() => {
        return !arrayEquals(props.defaultFileTypes, props.fileTypes)
    }, [props.fileTypes])
    useEffect(() => {
        props.setFileTypes(
            fileTypesString
                .split(" ")
                .filter(l => !isBlank(l))
        )
    }, [fileTypesString]);
    useEffect(() => {
        setFileTypesString(props.fileTypes.join(" "))
    }, [canBeResetTypes]);

    const [urlsString, setUrlsString] = useState<string>("")
    const canBeResetBlacklistedUrls = useMemo(() => {
        return !arrayEquals(props.defaultBlacklistedUrls, props.blacklistedUrls)
    }, [props.blacklistedUrls])
    useEffect(() => {
        props.setBlacklistedUrls(
            urlsString
                .split("\n")
                .filter(l => !isBlank(l))
        )
    }, [urlsString]);
    useEffect(() => {
        setUrlsString(props.blacklistedUrls.join("\n"))
    }, [canBeResetBlacklistedUrls]);

    const selectedLimit = SIZE_LIMITS.some(([kb]) => kb === props.captureFileSizeMinimumKb)
        ? props.captureFileSizeMinimumKb
        : 0

    return <ToggleItem
        title="config_auto_capture_links"
        description="config_auto_capture_links_description"
        value={props.value}
        toggle={props.toggle}
    >
        <div className="mt-4 space-y-4">
            <div className="space-y-1.5">
                <AutoGrowingTextarea
                    className={cn(inputStyles, "py-1.5 font-mono text-xs leading-relaxed")}
                    value={fileTypesString}
                    onChange={(event) => {
                        setFileTypesString(event.target.value.toLowerCase())
                    }}
                />
                <p className="text-xs text-muted-foreground">
                    {browser.i18n.getMessage("config_auto_capture_links_file_extensions_description")}
                </p>
                {canBeResetTypes && <ResetButton onClick={() => props.setFileTypes(props.defaultFileTypes)}/>}
            </div>
            <Field label="Ignored Url patterns" hint={browser.i18n.getMessage("config_blacklisted_urls_description")}>
                <AutoGrowingTextarea
                    className={cn(inputStyles, "py-1.5 font-mono text-xs leading-relaxed")}
                    value={urlsString}
                    onChange={(event) => {
                        setUrlsString(event.target.value)
                    }}
                />
                {
                    canBeResetBlacklistedUrls &&
                    <ResetButton onClick={() => props.setBlacklistedUrls(props.defaultBlacklistedUrls)}/>
                }
            </Field>
            <Field label={browser.i18n.getMessage("config_capture_file_size_limit_kb")}>
                <div className="flex items-center gap-2">
                    <Select
                        value={String(selectedLimit)}
                        onValueChange={(value) => props.setCaptureFileSizeMinimumKb(Number(value))}
                    >
                        <SelectTrigger className="flex-1"><SelectValue/></SelectTrigger>
                        <SelectContent>
                            {SIZE_LIMITS.map(([kb, name]) => <SelectItem key={kb} value={String(kb)}>{name}</SelectItem>)}
                        </SelectContent>
                    </Select>
                    <span className="text-xs text-muted-foreground">Custom value:</span>
                    <Input
                        type="number"
                        min={0}
                        placeholder="Enter KB"
                        value={props.captureFileSizeMinimumKb}
                        onChange={(e) => props.setCaptureFileSizeMinimumKb(Number(e.target.value || 0))}
                        className="w-28"
                    />
                    <span className="text-xs text-muted-foreground">KB</span>
                </div>
            </Field>
            <Field
                label={browser.i18n.getMessage("config_bypass_shortcut")}
                hint={browser.i18n.getMessage("config_bypass_shortcut_description")}
            >
                <ShortcutCapture
                    value={props.bypassShortcut}
                    defaultValue={props.defaultBypassShortcut}
                    onChange={props.setBypassShortcut}
                />
            </Field>
        </div>
    </ToggleItem>
}

const SIZE_LIMITS: [kb: number, name: string][] = [
    [0, "Custom / No limit"],
    [102400, "100 MB"],
    [512000, "500 MB"],
    [1048576, "1 GB"],
]

function ShortcutCapture(
    props: {
        value: string,
        defaultValue?: string,
        onChange: (shortcut: string) => void,
        className?: string,
    }
) {
    const [isCapturing, setIsCapturing] = useState(false)
    const [heldModifiers, setHeldModifiers] = useState<string[]>([])
    const canBeReset = useMemo(() => {
        return props.defaultValue !== undefined && props.defaultValue !== props.value
    }, [props.defaultValue, props.value])
    // ctrl+click is the secondary click on mac, the click never reaches the page
    const isUnusableOnMac = useMemo(() => {
        return isMac() && parseShortcut(props.value).includes("Control")
    }, [props.value])

    function stopCapturing(target: EventTarget | null) {
        setHeldModifiers([])
        setIsCapturing(false)
        ;(target as HTMLElement | null)?.blur()
    }

    function modifiersOf(e: React.KeyboardEvent): string[] {
        const modifiers: string[] = []
        if (e.ctrlKey) modifiers.push("Control")
        if (e.altKey) modifiers.push("Alt")
        if (e.shiftKey) modifiers.push("Shift")
        if (e.metaKey) modifiers.push("Meta")
        return modifiers
    }

    return <div className="space-y-1.5">
            <Input
                type="text"
                readOnly
                value={isCapturing ? normalizeShortcut(heldModifiers) : props.value}
                placeholder={
                    isCapturing
                        ? browser.i18n.getMessage("config_press_a_key")
                        : props.value
                }
                onFocus={() => setIsCapturing(true)}
                onBlur={() => {
                    setHeldModifiers([])
                    setIsCapturing(false)
                }}
                onKeyDown={(e) => {
                    // tab is left alone, it is the only way out of the field with the keyboard
                    if (e.key === "Tab") {
                        stopCapturing(null)
                        return
                    }
                    e.preventDefault()
                    e.stopPropagation()
                    // escape cancels and keeps the previous shortcut
                    if (e.key === "Escape") {
                        stopCapturing(e.target)
                        return
                    }
                    const modifiers = modifiersOf(e)
                    if (isModifierKey(e.key)) {
                        setHeldModifiers(modifiers)
                        return
                    }
                    props.onChange(normalizeShortcut([...modifiers, e.key]))
                    stopCapturing(e.target)
                }}
                onKeyUp={(e) => {
                    // a shortcut made only of modifiers is taken when the first one is released
                    if (!isCapturing || heldModifiers.length === 0) {
                        return
                    }
                    e.preventDefault()
                    props.onChange(normalizeShortcut(heldModifiers))
                    stopCapturing(e.target)
                }}
                className={cn("cursor-pointer select-none", props.className)}
            />
        {
            isUnusableOnMac && (
                <div className="text-xs text-warning">
                    {browser.i18n.getMessage("config_bypass_shortcut_control_mac_warning")}
                </div>
            )
        }
        {
            canBeReset &&
            <ResetButton onClick={() => props.defaultValue !== undefined && props.onChange(props.defaultValue)}/>
        }
    </div>
}

function HttpApiSection(
    props: {
        port: number,
        setPort: (number: number) => void,
        apiKey: string,
        setApiKey: (key: string) => void,
        onRequestTestPort: () => void,
        testResult: PortTestResult | null,
    }
) {
    const [value, setValue] = useState(props.port)
    useEffect(() => {
        setValue(props.port)
    }, [props.port])

    function emitData() {
        const newPort = constraintIn(value, Configs.MIN_ALLOWED_PORT, Configs.MAX_ALLOWED_PORT)
        setValue(newPort)
        props.setPort(newPort)
    }

    const result = props.testResult
    return <>
        <OptionItem
            title={browser.i18n.getMessage("config_port")}
            description={browser.i18n.getMessage("config_port_description")}
            toggle={
                <div className="flex gap-2">
                    <Input
                        value={value}
                        onBlur={() => emitData()}
                        onChange={(event) => {
                            const v = event.target.value
                            const n = Number.parseInt(v)
                            if (Number.isNaN(n)) {
                                return
                            }
                            setValue(n)
                        }}
                        type="number" className="w-24"/>
                    <Button variant="secondary" onClick={() => props.onRequestTestPort()}>
                        {browser.i18n.getMessage("test")}
                    </Button>
                </div>
            }
        >
            {
                result && <p role="status" className={
                    cn("mt-2 whitespace-pre-line text-xs", result.isSuccess ? "text-success" : "text-destructive")
                }>
                    {browser.i18n.getMessage(
                        result.isSuccess ? "config_port_connection_success" : "config_port_connection_fail",
                        [`${result.port}`]
                    )}
                    {result.message && `\n${result.message}`}
                </p>
            }
        </OptionItem>
        <OptionItem
            title={browser.i18n.getMessage("config_api_key")}
            description={browser.i18n.getMessage("config_api_key_description")}
            toggle={
                <Input
                    value={props.apiKey}
                    onChange={event => {
                        props.setApiKey(event.target.value)
                    }}
                    type="text"
                    className="w-44"
                />
            }
        />
    </>
}

function NativeMessagingSection(
    props: {
        isNativeMessagingAvailable: boolean | null
    }
) {
    const available = props.isNativeMessagingAvailable
    return <OptionItem
        title={browser.i18n.getMessage("config_native_messaging_host")}
        description={browser.i18n.getMessage("config_native_messaging_host_description")}
        toggle={
            available !== null && <Badge variant={available ? "success" : "warning"}>
                {browser.i18n.getMessage(
                    available ? "config_native_messaging_host_reachable" : "config_native_messaging_host_not_reachable"
                )}
            </Badge>
        }
    />
}

function SendCookiesSection(
    props: {
        enabled: boolean,
        toggle: (v: boolean) => void
    }
) {
    return <ToggleItem title="config_send_cookies" description="config_send_cookies_descrption"
                       value={props.enabled} toggle={props.toggle}/>
}

export default defineExtensionEntry()
    .withType(OptionUiEntryType)
    .withInit(async (ctx) => {
        const vm = new ToolsViewModel(ctx.getLatestConfig())
        const container = document.getElementById("app")!
        createRoot(container).render(
            <App vm={vm}/>
        )
    })
