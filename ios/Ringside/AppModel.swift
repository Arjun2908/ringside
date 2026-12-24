import SwiftUI
import WebKit
import WidgetKit

/// What the native shell knows: which tab is showing, the web view behind each tab,
/// whether anyone is signed in, and the widget key.
@MainActor
final class AppModel: ObservableObject {
    @Published var hasLoadedOnce = false
    @Published var problem: String?
    @Published var colorScheme: ColorScheme? = .dark
    @Published var sharedFile: SharedFile?
    @Published var signedIn: Bool
    @Published var selection: AppTab = .today

    /// One web view per tab, made the first time the tab is shown. They share cookies.
    private(set) var webs: [AppTab: WKWebView] = [:]
    private var pendingPaths: [AppTab: String] = [:]
    private var backgroundedAt: Date?
    private var requestingToken = false
    /// Debug builds only: show the tab bar without signing in, so it can be checked in a simulator.
    private let forceTabs: Bool

    init() {
        #if DEBUG
        forceTabs = UserDefaults.standard.bool(forKey: "RingsideForceTabs")
        #else
        forceTabs = false
        #endif
        signedIn = forceTabs
    }

    var backgroundColor: Color { colorScheme == .light ? .rsLightBackground : .rsBackground }

    func url(for path: String) -> URL {
        URL(string: path, relativeTo: Config.baseURL)?.absoluteURL ?? Config.baseURL
    }

    /// True for pages of the Ringside deployment itself (as opposed to Oura's sign-in).
    func isOwnPage(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.host == Config.baseURL.host
    }

    // MARK: Tabs

    /// Tapping the tab you are already on takes that tab back to its first page.
    var tabSelection: Binding<AppTab> {
        Binding(
            get: { self.selection },
            set: { tab in
                if tab == self.selection { self.goToRoot(tab) }
                self.selection = tab
            }
        )
    }

    func web(for tab: AppTab) -> WKWebView? { webs[tab] }

    func adopt(_ web: WKWebView, for tab: AppTab) {
        webs[tab] = web
    }

    func startURL(for tab: AppTab) -> URL {
        let path = pendingPaths.removeValue(forKey: tab) ?? tab.rootPath
        return url(for: path)
    }

    private func goToRoot(_ tab: AppTab) {
        guard let web = webs[tab] else { return }
        if web.url?.path == tab.rootPath {
            web.scrollView.setContentOffset(CGPoint(x: 0, y: -web.scrollView.adjustedContentInset.top), animated: true)
        } else {
            web.load(URLRequest(url: url(for: tab.rootPath)))
        }
    }

    // MARK: Navigation

    func open(deepLink: URL) {
        guard let path = Config.path(fromDeepLink: deepLink) else { return }
        let tab = signedIn ? AppTab.forPath(path) : .today
        selection = tab
        if let web = webs[tab] {
            web.load(URLRequest(url: url(for: path)))
        } else {
            pendingPaths[tab] = path
        }
    }

    func retry() {
        problem = nil
        let tab = signedIn ? selection : .today
        guard let web = webs[tab] else { return }
        if web.url != nil {
            web.reload()
        } else {
            web.load(URLRequest(url: url(for: tab.rootPath)))
        }
    }

    func becameActive() {
        WidgetCenter.shared.reloadAllTimelines()
        // After a while away the page is stale; a reload also lets the web app sync with Oura.
        if let since = backgroundedAt, Date().timeIntervalSince(since) > 10 * 60, problem == nil {
            for (_, web) in webs where isOwnPage(web.url) { web.reload() }
        }
        backgroundedAt = nil
    }

    func wentToBackground() {
        backgroundedAt = Date()
    }

    // MARK: Page events

    func pageFinished(_ webView: WKWebView, tab: AppTab) {
        hasLoadedOnce = true
        problem = nil
        guard isOwnPage(webView.url), let path = webView.url?.path else { return }
        syncTheme(webView)
        if path.hasPrefix("/signin") {
            signedOut(from: tab)
        } else if !path.hasPrefix("/privacy"), !path.hasPrefix("/terms") {
            if !signedIn { signedIn = true }
            if SummaryStore.token == nil { requestWidgetKey(webView) }
        }
    }

    func pageFailed(_ error: Error, tab: AppTab) {
        let ns = error as NSError
        // Cancelled loads (a new navigation replaced this one) and handed-off downloads are not failures.
        if ns.domain == NSURLErrorDomain, ns.code == NSURLErrorCancelled { return }
        if ns.domain == "WebKitErrorDomain", ns.code == 102 { return }
        // Only the tab in front gets to put up the error screen.
        guard !signedIn || tab == selection else { return }
        problem = ns.code == NSURLErrorNotConnectedToInternet
            ? "You appear to be offline. Your widgets keep showing the last day they loaded."
            : error.localizedDescription
    }

    /// The web app keeps its theme on <html data-theme>; match the status bar and overscroll colour to it.
    private func syncTheme(_ webView: WKWebView) {
        webView.evaluateJavaScript("document.documentElement.dataset.theme || 'dark'") { [weak self] value, _ in
            let theme = value as? String
            Task { @MainActor in
                guard let self else { return }
                switch theme {
                case "light": self.colorScheme = .light
                case "auto": self.colorScheme = nil
                default: self.colorScheme = .dark
                }
                let background = UIColor(self.colorScheme == .light ? Color.rsLightBackground : Color.rsBackground)
                for (_, web) in self.webs { web.underPageBackgroundColor = background }
            }
        }
    }

    /// The session ended (or never started): fall back to the single sign-in page.
    private func signedOut(from tab: AppTab) {
        if SummaryStore.token != nil {
            Task {
                await SummaryStore.revoke()
                WidgetCenter.shared.reloadAllTimelines()
            }
        }
        guard signedIn, !forceTabs else { return }
        // Keep the web view that is showing the sign-in page; the others would only redirect there too.
        if let showing = webs[tab] { webs = [.today: showing] }
        pendingPaths = [:]
        selection = .today
        signedIn = false
    }

    // MARK: Widget key

    /// Ask the server, from inside the signed-in page, for a read-only key the widgets can use.
    private func requestWidgetKey(_ webView: WKWebView) {
        guard !requestingToken else { return }
        requestingToken = true
        let script = """
        const r = await fetch('/api/device/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Ringside-App': '1' },
          body: JSON.stringify({ name: deviceName })
        });
        if (!r.ok) { return null; }
        const j = await r.json();
        return typeof j.token === 'string' ? j.token : null;
        """
        webView.callAsyncJavaScript(script, arguments: ["deviceName": UIDevice.current.name], in: nil, in: .defaultClient) { [weak self] result in
            var token: String?
            if case .success(let value) = result { token = value as? String }
            Task { @MainActor in
                self?.requestingToken = false
                if let token, !token.isEmpty {
                    SummaryStore.token = token
                    _ = try? await SummaryStore.fetch()
                    WidgetCenter.shared.reloadAllTimelines()
                }
            }
        }
    }
}
