import SwiftUI
import WebKit
import WidgetKit

/// What the native shell knows: where the web app is, whether it loaded, and the widget key.
@MainActor
final class AppModel: ObservableObject {
    @Published var hasLoadedOnce = false
    @Published var problem: String?
    @Published var colorScheme: ColorScheme? = .dark
    @Published var sharedFile: SharedFile?

    weak var web: WKWebView?
    private var pendingPath: String?
    private var backgroundedAt: Date?
    private var requestingToken = false

    var backgroundColor: Color { colorScheme == .light ? .rsLightBackground : .rsBackground }

    var startURL: URL { url(for: pendingPath ?? "/") }

    func url(for path: String) -> URL {
        URL(string: path, relativeTo: Config.baseURL)?.absoluteURL ?? Config.baseURL
    }

    /// True for pages of the Ringside deployment itself (as opposed to Oura's sign-in).
    func isOwnPage(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.host == Config.baseURL.host
    }

    // MARK: Navigation

    func open(deepLink: URL) {
        guard let path = Config.path(fromDeepLink: deepLink) else { return }
        if let web {
            web.load(URLRequest(url: url(for: path)))
        } else {
            pendingPath = path
        }
    }

    func retry() {
        problem = nil
        guard let web else { return }
        if web.url != nil {
            web.reload()
        } else {
            web.load(URLRequest(url: startURL))
        }
    }

    func becameActive() {
        WidgetCenter.shared.reloadAllTimelines()
        // After a while away the page is stale; a reload also lets the web app sync with Oura.
        if let since = backgroundedAt, Date().timeIntervalSince(since) > 10 * 60, problem == nil, isOwnPage(web?.url) {
            web?.reload()
        }
        backgroundedAt = nil
    }

    func wentToBackground() {
        backgroundedAt = Date()
    }

    // MARK: Page events

    func pageFinished(_ webView: WKWebView) {
        hasLoadedOnce = true
        problem = nil
        guard isOwnPage(webView.url), let path = webView.url?.path else { return }
        syncTheme(webView)
        if path.hasPrefix("/signin") {
            signedOut()
        } else if !path.hasPrefix("/privacy"), !path.hasPrefix("/terms"), SummaryStore.token == nil {
            requestWidgetKey(webView)
        }
    }

    func pageFailed(_ error: Error) {
        let ns = error as NSError
        // Cancelled loads (a new navigation replaced this one) and handed-off downloads are not failures.
        if ns.domain == NSURLErrorDomain, ns.code == NSURLErrorCancelled { return }
        if ns.domain == "WebKitErrorDomain", ns.code == 102 { return }
        problem = ns.code == NSURLErrorNotConnectedToInternet
            ? "You appear to be offline. Your widgets keep showing the last day they loaded."
            : error.localizedDescription
    }

    /// The web app keeps its theme on <html data-theme>; match the status bar and overscroll colour to it.
    private func syncTheme(_ webView: WKWebView) {
        webView.evaluateJavaScript("document.documentElement.dataset.theme || 'dark'") { [weak self] value, _ in
            Task { @MainActor in
                guard let self else { return }
                switch value as? String {
                case "light": self.colorScheme = .light
                case "auto": self.colorScheme = nil
                default: self.colorScheme = .dark
                }
                let background = UIColor(self.colorScheme == .light ? Color.rsLightBackground : Color.rsBackground)
                webView.underPageBackgroundColor = background
            }
        }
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
            Task { @MainActor in
                self?.requestingToken = false
                if case .success(let value) = result, let token = value as? String, !token.isEmpty {
                    SummaryStore.token = token
                    _ = try? await SummaryStore.fetch()
                    WidgetCenter.shared.reloadAllTimelines()
                }
            }
        }
    }

    private func signedOut() {
        guard SummaryStore.token != nil else { return }
        Task {
            await SummaryStore.revoke()
            WidgetCenter.shared.reloadAllTimelines()
        }
    }
}
