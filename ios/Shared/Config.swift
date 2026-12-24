import Foundation

/// The few constants the app and its widgets share.
enum Config {
    /// The Ringside deployment to open. Set `RingsideBaseURL` in Info.plist (see project.yml).
    static let baseURL: URL = {
        if let raw = Bundle.main.object(forInfoDictionaryKey: "RingsideBaseURL") as? String,
           let url = URL(string: raw), url.scheme == "https", url.host != nil {
            return url
        }
        return URL(string: "https://ringside-ashy.vercel.app")!
    }()

    static let appGroup = "group.com.arjun2908.ringside"
    static let urlScheme = "ringside"
    static let userAgent = "RingsideiOS/1.0"

    /// `ringside://open?path=/sleep` → the page to show, or nil if the link is not one of ours.
    static func path(fromDeepLink url: URL) -> String? {
        guard url.scheme == urlScheme else { return nil }
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
        let path = items?.first(where: { $0.name == "path" })?.value ?? "/"
        // Only ever a path on our own site: no scheme, no host, no protocol-relative trick.
        guard path.hasPrefix("/"), !path.hasPrefix("//"), !path.contains("\\") else { return "/" }
        return path
    }

    static func deepLink(_ path: String) -> URL {
        var c = URLComponents()
        c.scheme = urlScheme
        c.host = "open"
        c.queryItems = [URLQueryItem(name: "path", value: path)]
        return c.url ?? URL(string: "ringside://open")!
    }
}
