import Foundation

/// Where the app leaves its read-only key and the last summary for the widgets to pick up.
/// Both live in the shared App Group container, which only this app and its widgets can read.
enum SummaryStore {
    enum LoadError: Error, Equatable {
        case signedOut
        case network
        case server(Int)
    }

    private static let tokenKey = "deviceToken"
    private static let cacheKey = "summaryCache"

    static var defaults: UserDefaults { UserDefaults(suiteName: Config.appGroup) ?? .standard }

    static var token: String? {
        get { defaults.string(forKey: tokenKey) }
        set {
            if let newValue, !newValue.isEmpty {
                defaults.set(newValue, forKey: tokenKey)
            } else {
                defaults.removeObject(forKey: tokenKey)
            }
        }
    }

    static var cached: Summary? {
        get {
            guard let data = defaults.data(forKey: cacheKey) else { return nil }
            return try? JSONDecoder().decode(Summary.self, from: data)
        }
        set {
            if let newValue, let data = try? JSONEncoder().encode(newValue) {
                defaults.set(data, forKey: cacheKey)
            } else {
                defaults.removeObject(forKey: cacheKey)
            }
        }
    }

    static func clear() {
        token = nil
        cached = nil
    }

    private static func request(_ path: String, method: String, token: String) -> URLRequest {
        var req = URLRequest(url: Config.baseURL.appendingPathComponent(path))
        req.httpMethod = method
        req.timeoutInterval = 20
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        req.setValue(Config.userAgent, forHTTPHeaderField: "User-Agent")
        return req
    }

    /// Fetch the latest summary and remember it. A 401 means the key was revoked, so it is dropped.
    @discardableResult
    static func fetch(session: URLSession = .shared) async throws -> Summary {
        guard let token else { throw LoadError.signedOut }
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request("api/widget/summary", method: "GET", token: token))
        } catch {
            throw LoadError.network
        }
        guard let http = response as? HTTPURLResponse else { throw LoadError.network }
        if http.statusCode == 401 {
            clear()
            throw LoadError.signedOut
        }
        guard http.statusCode == 200 else { throw LoadError.server(http.statusCode) }
        guard let summary = try? JSONDecoder().decode(Summary.self, from: data) else { throw LoadError.server(200) }
        cached = summary
        return summary
    }

    /// Give the key back to the server (on sign-out) and forget it locally either way.
    static func revoke(session: URLSession = .shared) async {
        guard let token else { return }
        clear()
        _ = try? await session.data(for: request("api/device/token", method: "DELETE", token: token))
    }
}
