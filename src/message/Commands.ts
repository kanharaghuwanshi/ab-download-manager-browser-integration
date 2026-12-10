export const DefinedCommands = Object.freeze({
    ADD_DOWNLOAD: "add_download",
    SHOW_ALERT: "show_alert",
    SHOW_LOG: "show_log",
    CHECK_SELECTED_TEXT_FOR_LINKS: "check_selected_text_for_links",
    // MyIDM: send every link of the page to the app (the app's multi-add dialog filters them)
    CHECK_ALL_LINKS_IN_PAGE: "check_all_links_in_page",
    TEST_NATIVE_MESSAGING: "test_native_messaging",
    TEST_HTTP_PORT: "test_http_port",
    IS_APP_REACHABLE: "is_app_reachable",
    // MyIDM
    DOWNLOAD_PAGE_WITH_YTDLP: "download_page_with_ytdlp",
    // MyIDM: a click on a download button that the content script put on the page
    PAGE_BUTTON_DOWNLOAD: "page_button_download",
    GET_HEADERS: "get_headers",
    SET_HOLDING_KEY: "set_holding_key",
    GET_PLATFORM: "get_platform",
    DOWNLOADABLE_MEDIA_DETECTED: "downloadable_media_detected",
})
