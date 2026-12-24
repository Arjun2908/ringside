import SwiftUI
import UIKit
import WebKit

/// The web app, full screen, with the handful of things a browser tab would otherwise do for it.
struct WebContainer: UIViewRepresentable {
    @ObservedObject var model: AppModel
    var tab: AppTab

    func makeCoordinator() -> Coordinator { Coordinator(model: model, tab: tab) }

    func makeUIView(context: Context) -> WKWebView {
        // Coming back from the sign-in page, Today keeps the web view it already has.
        let web = model.web(for: tab) ?? Self.makeWebView()
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator

        let refresh = UIRefreshControl()
        refresh.tintColor = UIColor(Color.rsInk2)
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.pulledToRefresh(_:)), for: .valueChanged)
        web.scrollView.refreshControl = refresh

        if model.web(for: tab) == nil {
            model.adopt(web, for: tab)
            web.load(URLRequest(url: model.startURL(for: tab)))
        }
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    private static func makeWebView() -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.applicationNameForUserAgent = Config.userAgent
        config.allowsInlineMediaPlayback = true
        // An installed app should not pinch-zoom like a web page.
        let noZoom = """
        (function () {
          var m = document.querySelector('meta[name=viewport]');
          if (m && m.content.indexOf('user-scalable') === -1) { m.content += ', maximum-scale=1, user-scalable=no'; }
        })();
        """
        config.userContentController.addUserScript(WKUserScript(source: noZoom, injectionTime: .atDocumentEnd, forMainFrameOnly: true))

        let web = WKWebView(frame: .zero, configuration: config)
        web.allowsBackForwardNavigationGestures = true
        web.allowsLinkPreview = false
        web.isOpaque = false
        let background = UIColor(Color.rsBackground)
        web.backgroundColor = background
        web.underPageBackgroundColor = background
        web.scrollView.backgroundColor = background
        // The page lays itself out around the notch, home indicator and tab bar with CSS safe-area insets.
        web.scrollView.contentInsetAdjustmentBehavior = .never
        return web
    }

    @MainActor
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
        private let model: AppModel
        private let tab: AppTab
        private var downloadURL: URL?

        init(model: AppModel, tab: AppTab) {
            self.model = model
            self.tab = tab
        }

        @objc func pulledToRefresh(_ sender: UIRefreshControl) {
            model.web(for: tab)?.reload()
            // Never leave the spinner hanging if the load stalls.
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: 6_000_000_000)
                sender.endRefreshing()
            }
        }

        /// Ringside's own pages and Oura's sign-in stay in the app; everything else opens in the browser.
        private func staysInApp(_ url: URL) -> Bool {
            guard let host = url.host?.lowercased() else { return true } // about:blank and friends
            if host == Config.baseURL.host?.lowercased() { return true }
            return host == "ouraring.com" || host.hasSuffix(".ouraring.com")
        }

        // MARK: WKNavigationDelegate

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.cancel)
                return
            }
            let scheme = url.scheme?.lowercased() ?? ""
            if scheme == "http" || scheme == "https" || scheme == "about" {
                if navigationAction.targetFrame?.isMainFrame == false || staysInApp(url) {
                    decisionHandler(.allow)
                } else {
                    UIApplication.shared.open(url)
                    decisionHandler(.cancel)
                }
                return
            }
            // mailto:, tel: and the like belong to the system.
            if UIApplication.shared.canOpenURL(url) { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            let disposition = (navigationResponse.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased() ?? ""
            if disposition.hasPrefix("attachment") || !navigationResponse.canShowMIMEType {
                decisionHandler(.download) // the CSV and JSON exports
            } else {
                decisionHandler(.allow)
            }
        }

        func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
            download.delegate = self
        }

        func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
            download.delegate = self
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            webView.scrollView.refreshControl?.endRefreshing()
            model.pageFinished(webView, tab: tab)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            webView.scrollView.refreshControl?.endRefreshing()
            model.pageFailed(error, tab: tab)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            webView.scrollView.refreshControl?.endRefreshing()
            model.pageFailed(error, tab: tab)
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            webView.reload()
        }

        // MARK: WKUIDelegate

        /// Links that ask for a new window: there is only one window here.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = navigationAction.request.url {
                if staysInApp(url) {
                    webView.load(navigationAction.request)
                } else {
                    UIApplication.shared.open(url)
                }
            }
            return nil
        }

        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            present(alert, from: webView) { completionHandler(false) }
        }

        func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            present(alert, from: webView) { completionHandler() }
        }

        private func present(_ alert: UIAlertController, from webView: WKWebView, orElse fallback: () -> Void) {
            if let presenter = webView.window?.rootViewController {
                presenter.present(alert, animated: true)
            } else {
                fallback()
            }
        }

        // MARK: WKDownloadDelegate

        func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
            let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            // lastPathComponent keeps a hostile filename from climbing out of the folder.
            let name = URL(fileURLWithPath: suggestedFilename).lastPathComponent
            let url = folder.appendingPathComponent(name.isEmpty ? "ringside-export" : name)
            downloadURL = url
            completionHandler(url)
        }

        func downloadDidFinish(_ download: WKDownload) {
            guard let url = downloadURL else { return }
            downloadURL = nil
            model.sharedFile = SharedFile(url: url)
        }

        func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
            downloadURL = nil
        }
    }
}
