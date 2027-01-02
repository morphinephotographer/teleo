// teleo. for Mac. The studio and Reader are the same as on teleo.cc and are
// carried inside the app (Resources/app.html); recognition is native, see
// Speech.swift. This file adds the window, menus, file panels, permissions
// and keeping the screen awake while reading.

import AppKit
import IOKit.pwr_mgt
import WebKit

let homeHost = "teleo.cc"
/// The page inside the app runs under this address, so the phone remote works.
let startURL = URL(string: "https://teleo.cc/studio")!

// MARK: - Page bridge

/// Runs before the page's own scripts.
/// - Marks the page as an installed app (same layout as the installed web app).
/// - Routes `navigator.wakeLock` to a native power assertion, because WKWebView
///   does not keep the display awake by itself.
let bridgeScript = """
(() => {
  try { Object.defineProperty(navigator, 'standalone', { get: () => true, configurable: true }); } catch (e) {}
  const post = (on) => { try { webkit.messageHandlers.teleoWake.postMessage(on); } catch (e) {} };
  let active = new Set();
  class TeleoWakeLock extends EventTarget {
    constructor() { super(); this.type = 'screen'; this.released = false; this.onrelease = null; }
    async release() {
      if (this.released) return;
      this.released = true;
      active.delete(this);
      if (active.size === 0) post(false);
      const ev = new Event('release');
      if (typeof this.onrelease === 'function') this.onrelease(ev);
      this.dispatchEvent(ev);
    }
  }
  const wakeLock = { request: async () => { const l = new TeleoWakeLock(); active.add(l); post(true); return l; } };
  try { Object.defineProperty(navigator, 'wakeLock', { get: () => wakeLock, configurable: true }); } catch (e) {}
  addEventListener('pagehide', () => { active.clear(); post(false); });
})();
"""

// MARK: - Keep display awake while reading

@MainActor
final class Awake {
    private var assertion: IOPMAssertionID = 0
    private var activity: NSObjectProtocol?

    func set(_ on: Bool) {
        if on {
            guard assertion == 0 else { return }
            IOPMAssertionCreateWithName(
                kIOPMAssertionTypePreventUserIdleDisplaySleep as CFString,
                IOPMAssertionLevel(kIOPMAssertionLevelOn),
                "teleo. is reading a script" as CFString,
                &assertion)
            // Stops App Nap and timer throttling so scrolling stays smooth,
            // even when the reader is on a second display behind other windows.
            activity = ProcessInfo.processInfo.beginActivity(
                options: [.userInitiated, .idleDisplaySleepDisabled, .latencyCritical],
                reason: "Reading a script")
        } else {
            if assertion != 0 { IOPMAssertionRelease(assertion); assertion = 0 }
            if let a = activity { ProcessInfo.processInfo.endActivity(a); activity = nil }
        }
    }
}

// MARK: - Window controller

@MainActor
final class BrowserController: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate,
    WKDownloadDelegate, WKScriptMessageHandler
{
    let window: NSWindow
    let webView: WKWebView
    private let awake = Awake()
    private var revealed = false
    /// The next navigation is our own page, not a click.
    private var openingPage = false
    let speech = SpeechService()
    private(set) var selfTest: SelfTest?

    static let studioBackground = NSColor(srgbRed: 0x17 / 255, green: 0x17 / 255, blue: 0x19 / 255, alpha: 1)

    override init() {
        let config = WKWebViewConfiguration()
        // Persistent store: the library (IndexedDB) and settings survive restarts.
        config.websiteDataStore = .default()
        config.suppressesIncrementalRendering = false
        config.mediaTypesRequiringUserActionForPlayback = []
        config.applicationNameForUserAgent = "Version/18.0 Safari/605.1.15 teleo.mac"
        let prefs = config.preferences
        prefs.isElementFullscreenEnabled = true
        prefs.javaScriptCanOpenWindowsAutomatically = false
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        let controller = WKUserContentController()
        controller.addUserScript(
            WKUserScript(source: bridgeScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController = controller

        webView = WKWebView(frame: .zero, configuration: config)
        webView.allowsMagnification = false
        webView.allowsBackForwardNavigationGestures = false
        webView.underPageBackgroundColor = Self.studioBackground

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered, defer: false)
        window.title = "teleo."
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        // The native compact unified toolbar retains system traffic-light
        // alignment without wasting a tall titlebar. Keep the actual controls;
        // never move their frames or replace them with custom buttons.
        let toolbar = NSToolbar(identifier: "teleo.main.titlebar")
        toolbar.allowsUserCustomization = false
        toolbar.displayMode = .iconOnly
        window.toolbar = toolbar
        window.toolbarStyle = .unifiedCompact
        window.titlebarSeparatorStyle = .none
        window.backgroundColor = Self.studioBackground
        window.appearance = NSAppearance(named: .darkAqua)
        window.minSize = NSSize(width: 360, height: 480)
        window.collectionBehavior = [.fullScreenPrimary, .managed]
        window.tabbingMode = .disallowed
        window.isReleasedWhenClosed = false
        window.contentView = webView
        window.center()
        window.setFrameAutosaveName("teleo.main")

        super.init()

        controller.add(WeakHandler(self), name: "teleoLocale")
        controller.add(WeakHandler(self), name: "teleoWake")
        controller.add(WeakHandler(self), name: "teleoSpeech")
        speech.emit = { [weak self] id, type, detail in
            MainActor.assumeIsolated { self?.tellPage(id, type, detail) }
        }
        webView.navigationDelegate = self
        webView.uiDelegate = self
        window.delegate = self

        if Bundle.main.infoDictionary?["TeleoStoreBuild"] as? Bool != true { selfTest = SelfTest(browser: self) }
        open(selfTest?.address ?? startURL)
        // Show the window as soon as the first frame is ready (or after a short
        // safety delay), so there is never a blank white window.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.reveal() }
    }

    func reveal() {
        guard !revealed else { return }
        revealed = true
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    // MARK: Page

    private static let page: String? = Bundle.main.url(forResource: "app", withExtension: "html")
        .flatMap { try? String(contentsOf: $0, encoding: .utf8) }

    /// Shows the page carried in the app; no internet needed.
    func open(_ url: URL) {
        speech.stop()
        guard let html = Self.page else {
            webView.loadHTMLString("<p>teleo. is damaged: app.html is missing.</p>", baseURL: nil)
            return
        }
        openingPage = true
        webView.loadSimulatedRequest(URLRequest(url: url), responseHTML: html)
    }

    func reload() { open(webView.url.flatMap { isHome($0) && $0.scheme == "https" ? $0 : nil } ?? startURL) }

    private func tellPage(_ id: Int, _ type: String, _ detail: String) {
        guard let data = try? JSONEncoder().encode([type, detail]),
            let arguments = String(data: data, encoding: .utf8)
        else { return }
        webView.evaluateJavaScript("window.__teleoSpeech?.(\(id), ...\(arguments))")
    }

    // MARK: Navigation

    private func isHome(_ url: URL?) -> Bool {
        guard let url else { return false }
        if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { return true }
        guard let host = url.host?.lowercased() else { return false }
        return host == homeHost || host.hasSuffix("." + homeHost)
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void
    ) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        if let url = action.request.url, action.targetFrame?.isMainFrame != false, !isHome(url) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        // Links to teleo. pages and reloads show the page in the app, never the site.
        if let url = action.request.url, url.scheme == "https", action.targetFrame?.isMainFrame == true {
            guard openingPage else {
                decisionHandler(.cancel)
                open(url)
                return
            }
            openingPage = false
        }
        decisionHandler(.allow)
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
        decisionHandler: @escaping @MainActor @Sendable (WKNavigationResponsePolicy) -> Void
    ) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        reveal()
        selfTest?.pageLoaded()
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reload()  // recover silently if WebKit's page process is killed
    }

    // target="_blank" links: external ones open in the default browser.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url {
            if isHome(url) { open(url) } else { NSWorkspace.shared.open(url) }
        }
        return nil
    }

    // MARK: Files

    func webView(
        _ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.beginSheetModal(for: window) { result in
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }

    private var exports: [ObjectIdentifier: ScriptExport] = [:]

    func download(
        _ download: WKDownload, decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping @MainActor @Sendable (URL?) -> Void
    ) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { result in
            guard result == .OK, let url = panel.url else { completionHandler(nil); return }
            let job = ScriptExport(destination: url)
            self.exports[ObjectIdentifier(download)] = job
            completionHandler(job.staging)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let job = exports.removeValue(forKey: ObjectIdentifier(download)) else { return }
        do {
            try job.finish()
        } catch {
            showExportError(error)
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        guard let job = exports.removeValue(forKey: ObjectIdentifier(download)) else { return }
        job.discard()
        showExportError(error)
    }

    private func showExportError(_ error: Error) {
        let alert = NSAlert(error: error)
        alert.messageText = (NSApp.delegate as? AppDelegate)?.tr("Export failed") ?? "Export failed"
        alert.informativeText = error.localizedDescription
        alert.beginSheetModal(for: window)
    }

    // MARK: Permissions and dialogs

    func webView(
        _ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
        decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void
    ) {
        // Voice follow: allow the microphone for teleo. itself; macOS still asks the user once.
        let host = origin.host.lowercased()
        decisionHandler(host == homeHost || host.hasSuffix("." + homeHost) ? .grant : .deny)
    }

    func webView(
        _ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(
        _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    // MARK: Wake lock bridge

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame else { return }
        if message.name == "teleoLocale", let locale = message.body as? String,
           ["ru","uk","en"].contains(locale) {
            (NSApp.delegate as? AppDelegate)?.updateLanguage(locale)
        } else if message.name == "teleoWake" {
            awake.set((message.body as? Bool) ?? false)
        } else if message.name == "teleoSpeech", let request = message.body as? [String: Any] {
            speech.handle(request)
        }
    }

    // MARK: Window

    func windowWillClose(_ notification: Notification) {
        awake.set(false)
        speech.stop()
    }
}

/// Avoids a retain cycle between WKUserContentController and the controller.
final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: (any WKScriptMessageHandler)?
    init(_ target: any WKScriptMessageHandler) { self.target = target }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        target?.userContentController(c, didReceive: m)
    }
}

// MARK: - App

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    var browser: BrowserController!

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.mainMenu = makeMenu()
        browser = BrowserController()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ notification: Notification) {
        browser?.speech.stop()
        VoskEngine.close()
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        browser.window.makeKeyAndOrderFront(nil)
        return true
    }

    @objc func reload() { browser.reload() }
    @objc func goHome() { browser.open(startURL) }
    /// For feedback on recognition: which recognizer ran and its errors, never the words.
    @objc func copyVoiceReport() {
        let info = Bundle.main.infoDictionary ?? [:]
        let system = ProcessInfo.processInfo.operatingSystemVersionString
        let report = """
            teleo. \(info["CFBundleShortVersionString"] ?? "") (\(info["CFBundleVersion"] ?? "")), macOS \(system)
            \(browser.speech.history.isEmpty ? "Voice follow has not been used yet." : browser.speech.history)
            """
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(report, forType: .string)
    }
    @objc func openSite() { pageCommand("help") }

    private var language = Bundle.main.preferredLocalizations.first ?? "en"
    func updateLanguage(_ locale: String) {
        guard language != locale else { return }
        language = locale
        NSApp.mainMenu = makeMenu()
    }
    fileprivate func tr(_ key: String) -> String {
        guard let path = Bundle.main.path(forResource: language, ofType: "lproj"),
            let bundle = Bundle(path: path) else { return key }
        return bundle.localizedString(forKey: key, value: key, table: "Menu")
    }
    private func pageCommand(_ name: String) {
        browser.webView.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent('teleo-menu',{detail:name}))",
            arguments: ["name":name], in: nil, in: .page, completionHandler: nil)
    }
    @objc func newScript() { pageCommand("new") }
    @objc func settings() { pageCommand("settings") }
    @objc func exportText() { pageCommand("export") }
    @objc func exportJSON() { pageCommand("exportJSON") }
    @objc func backupLibrary() { pageCommand("backup") }
    @objc func openScript() { pageCommand("import") }

    private func makeMenu() -> NSMenu {
        let main = NSMenu()

        let app = NSMenu()
        app.addItem(withTitle: tr("About teleo."), action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(withTitle: tr("Settings…"), action: #selector(settings), keyEquivalent: ",").target = self
        app.addItem(.separator())
        app.addItem(withTitle: tr("Hide teleo."), action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let others = app.addItem(withTitle: tr("Hide Others"), action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        others.keyEquivalentModifierMask = [.command, .option]
        app.addItem(withTitle: tr("Show All"), action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: tr("Quit teleo."), action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        main.addItem(withTitle: "teleo.", action: nil, keyEquivalent: "").submenu = app

        let file = NSMenu(title: tr("File"))
        file.addItem(withTitle: tr("New Script"), action: #selector(newScript), keyEquivalent: "n").target = self
        file.addItem(withTitle: tr("Import…"), action: #selector(openScript), keyEquivalent: "o").target = self
        file.addItem(.separator())
        let export = file.addItem(withTitle: tr("Export Text…"), action: #selector(exportText), keyEquivalent: "e")
        export.keyEquivalentModifierMask = [.command, .shift]
        export.target = self
        file.addItem(withTitle: tr("Export Script as JSON…"), action: #selector(exportJSON), keyEquivalent: "").target = self
        file.addItem(withTitle: tr("Export All Scripts…"), action: #selector(backupLibrary), keyEquivalent: "").target = self
        file.addItem(.separator())
        file.addItem(withTitle: tr("Close"), action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        main.addItem(withTitle: tr("File"), action: nil, keyEquivalent: "").submenu = file

        // Standard edit commands go to the page (typing, copy/paste, undo in the editor).
        // ⌘F is left to the page's own Find and replace.
        let edit = NSMenu(title: tr("Edit"))
        edit.addItem(withTitle: tr("Undo"), action: Selector(("undo:")), keyEquivalent: "z")
        let redo = edit.addItem(withTitle: tr("Redo"), action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(.separator())
        edit.addItem(withTitle: tr("Cut"), action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: tr("Copy"), action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: tr("Paste"), action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: tr("Select All"), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        main.addItem(withTitle: tr("Edit"), action: nil, keyEquivalent: "").submenu = edit

        let view = NSMenu(title: tr("View"))
        view.addItem(withTitle: tr("Reload"), action: #selector(reload), keyEquivalent: "r").target = self
        view.addItem(withTitle: tr("Studio"), action: #selector(goHome), keyEquivalent: "0").target = self
        view.addItem(.separator())
        let full = view.addItem(withTitle: tr("Enter Full Screen"), action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        full.keyEquivalentModifierMask = [.command, .control]
        main.addItem(withTitle: tr("View"), action: nil, keyEquivalent: "").submenu = view

        let window = NSMenu(title: tr("Window"))
        window.addItem(withTitle: tr("Minimize"), action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        window.addItem(withTitle: tr("Zoom"), action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        main.addItem(withTitle: tr("Window"), action: nil, keyEquivalent: "").submenu = window
        NSApp.windowsMenu = window

        let help = NSMenu(title: tr("Help"))
        help.addItem(withTitle: tr("teleo. Help"), action: #selector(openSite), keyEquivalent: "?").target = self
        help.addItem(withTitle: tr("Copy Voice Report"), action: #selector(copyVoiceReport), keyEquivalent: "").target = self
        main.addItem(withTitle: tr("Help"), action: nil, keyEquivalent: "").submenu = help
        NSApp.helpMenu = help

        return main
    }
}

MainActor.assumeIsolated {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    app.run()
}
