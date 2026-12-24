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

/// The five sections of the app, in tab-bar order. Each owns the pages listed under it on the site.
enum AppTab: String, CaseIterable, Identifiable {
    case today, body, insights, together, you

    var id: String { rawValue }

    var title: String {
        switch self {
        case .today: return "Today"
        case .body: return "Body"
        case .insights: return "Insights"
        case .together: return "Together"
        case .you: return "You"
        }
    }

    var symbol: String {
        switch self {
        case .today: return "sun.max"
        case .body: return "waveform.path.ecg"
        case .insights: return "lightbulb"
        case .together: return "person.2"
        case .you: return "person.crop.circle"
        }
    }

    var rootPath: String {
        switch self {
        case .today: return "/"
        case .body: return "/body"
        case .insights: return "/insights"
        case .together: return "/together"
        case .you: return "/you"
        }
    }

    private var prefixes: [String] {
        switch self {
        case .today: return []
        case .body: return ["/body", "/sleep", "/recovery", "/stress", "/activity", "/heart"]
        case .insights: return ["/insights", "/trends", "/lab", "/experiments", "/journal", "/records"]
        case .together: return ["/together"]
        case .you: return ["/you", "/ring", "/settings"]
        }
    }

    /// The tab a path on the site belongs to. Anything unrecognised opens under Today.
    static func forPath(_ path: String) -> AppTab {
        let clean = path.split(separator: "?").first.map(String.init) ?? path
        for tab in allCases where tab.prefixes.contains(where: { clean == $0 || clean.hasPrefix($0 + "/") }) {
            return tab
        }
        return .today
    }
}

