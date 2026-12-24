import Foundation

/// The latest day in a nutshell, as served by `/api/widget/summary`.
/// Text arrives already formatted so widgets match the app's units and wording.
struct Summary: Codable, Equatable {
    struct Score: Codable, Equatable {
        var value: Double?
        var delta: Double?
        /// 1 better than your normal, -1 worse, 0 ordinary.
        var verdict: Int
    }

    struct Scores: Codable, Equatable {
        var readiness: Score
        var sleep: Score
        var activity: Score
    }

    struct Sleep: Codable, Equatable {
        var minutes: Double?
        var text: String
        var needMinutes: Double
        var debtMinutes: Double?
    }

    struct Vital: Codable, Equatable, Identifiable {
        var key: String
        var label: String
        var text: String
        var verdict: Int
        var id: String { key }
    }

    struct Week: Codable, Equatable {
        var labels: [String]
        var readiness: [Double?]
        var sleepMinutes: [Double?]
    }

    struct Battery: Codable, Equatable {
        var level: Double
        var charging: Bool
    }

    var v: Int
    var empty: Bool
    var name: String
    var day: String?
    var dayLabel: String
    var generatedAt: String
    var headline: String
    var scores: Scores
    var sleep: Sleep
    var vitals: [Vital]
    var week: Week
    var battery: Battery?

    func vital(_ key: String) -> Vital? { vitals.first { $0.key == key } }
}

extension Summary {
    /// Invented numbers for the widget gallery and placeholders. Not anyone's data.
    static let sample = Summary(
        v: 1,
        empty: false,
        name: "Sample",
        day: "2026-01-01",
        dayLabel: "Thu, Jan 1",
        generatedAt: "2026-01-01T12:00:00Z",
        headline: "You slept 7h 12m, right at your need. HRV is in your normal range.",
        scores: Scores(
            readiness: Score(value: 82, delta: 3, verdict: 0),
            sleep: Score(value: 79, delta: -1, verdict: 0),
            activity: Score(value: 88, delta: 6, verdict: 1)
        ),
        sleep: Sleep(minutes: 432, text: "7h 12m", needMinutes: 435, debtMinutes: 40),
        vitals: [
            Vital(key: "hrv", label: "HRV", text: "64 ms", verdict: 0),
            Vital(key: "lowHr", label: "Lowest HR", text: "51 bpm", verdict: 0),
            Vital(key: "steps", label: "Steps yesterday", text: "9,240", verdict: 0),
        ],
        week: Week(
            labels: ["Fri", "Sat", "Sun", "Mon", "Tue", "Wed", "Thu"],
            readiness: [74, 80, 85, 71, 78, 84, 82],
            sleepMinutes: [401, 450, 470, 380, 415, 440, 432]
        ),
        battery: Battery(level: 76, charging: false)
    )
}
