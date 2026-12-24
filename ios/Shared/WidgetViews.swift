import SwiftUI
import WidgetKit

// Plain SwiftUI views for the widgets. They take a Summary and nothing else, so the
// widget extension can show them and the tests can render them to images.

func durationText(_ minutes: Double?) -> String {
    guard let minutes, minutes.isFinite else { return "–" }
    let m = Int(minutes.rounded())
    return "\(m / 60)h \(String(format: "%02d", m % 60))m"
}

func scoreText(_ value: Double?) -> String {
    guard let value, value.isFinite else { return "–" }
    return String(Int(value.rounded()))
}

/// "+3", "−4", or "" when there is nothing to compare with.
func deltaText(_ delta: Double?) -> String {
    guard let delta, delta.isFinite else { return "" }
    let d = Int(delta.rounded())
    if d == 0 { return "on your normal" }
    return "\(d > 0 ? "+" : "−")\(abs(d)) vs normal"
}

/// A 270° gauge, open at the bottom: the app's one recurring shape.
struct Dial: View {
    var value: Double?
    var color: Color
    var track: Color = .rsTrack
    var lineWidth: CGFloat = 8

    private var fraction: CGFloat {
        guard let value, value.isFinite else { return 0 }
        return CGFloat(min(max(value / 100, 0), 1))
    }

    var body: some View {
        ZStack {
            Circle()
                .trim(from: 0, to: 0.75)
                .stroke(track, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
            Circle()
                .trim(from: 0, to: 0.75 * fraction)
                .stroke(color, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .widgetAccentable()
        }
        .rotationEffect(.degrees(135))
        .padding(lineWidth / 2)
    }
}

private struct Stat: View {
    var label: String
    var value: String

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(label)
                .font(.system(size: 10, weight: .medium))
                .foregroundStyle(Color.rsInk2)
            Text(value)
                .font(.system(size: 13, weight: .semibold, design: .rounded))
                .foregroundStyle(Color.rsInk)
                .monospacedDigit()
        }
        .lineLimit(1)
        .minimumScaleFactor(0.8)
    }
}

// MARK: - Home Screen, small: readiness

struct TodaySmallView: View {
    var summary: Summary

    var body: some View {
        let r = summary.scores.readiness
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 4) {
                Text("Readiness")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(Color.rsInk2)
                Spacer(minLength: 0)
                if r.verdict < 0 {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.system(size: 10))
                        .foregroundStyle(Color.rsWarn)
                        .accessibilityLabel("Below your normal")
                }
            }
            Spacer(minLength: 2)
            ZStack {
                Dial(value: r.value, color: .rsRecovery, lineWidth: 9)
                Text(scoreText(r.value))
                    .font(.system(size: 34, weight: .semibold, design: .rounded))
                    .foregroundStyle(Color.rsInk)
                    .monospacedDigit()
            }
            .frame(maxWidth: .infinity)
            .frame(height: 84)
            Spacer(minLength: 2)
            HStack(alignment: .bottom) {
                Stat(label: "Sleep", value: summary.sleep.text)
                Spacer(minLength: 6)
                if let hrv = summary.vital("hrv") {
                    Stat(label: hrv.label, value: hrv.text)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Home Screen, medium: three scores, the week, one sentence

private struct ScoreColumn: View {
    var label: String
    var score: Summary.Score
    var color: Color

    var body: some View {
        VStack(spacing: 3) {
            ZStack {
                Dial(value: score.value, color: color, lineWidth: 6)
                Text(scoreText(score.value))
                    .font(.system(size: 19, weight: .semibold, design: .rounded))
                    .foregroundStyle(Color.rsInk)
                    .monospacedDigit()
            }
            .frame(width: 54, height: 54)
            Text(label)
                .font(.system(size: 10, weight: .medium))
                .foregroundStyle(Color.rsInk2)
                .lineLimit(1)
        }
    }
}

struct WeekBars: View {
    var values: [Double?]
    var labels: [String]
    var color: Color

    var body: some View {
        let present = values.compactMap { $0 }
        let lo = (present.min() ?? 0) - 8
        let hi = max((present.max() ?? 100), lo + 1)
        GeometryReader { geo in
            HStack(alignment: .bottom, spacing: 4) {
                ForEach(Array(values.enumerated()), id: \.offset) { index, value in
                    let isLast = index == values.count - 1
                    VStack(spacing: 3) {
                        Spacer(minLength: 0)
                        Capsule()
                            .fill(value == nil ? Color.rsTrack : color.opacity(isLast ? 1 : 0.45))
                            .frame(height: barHeight(value, lo: lo, hi: hi, available: geo.size.height - 14))
                        Text(String((index < labels.count ? labels[index] : " ").prefix(1)))
                            .font(.system(size: 8, weight: .medium))
                            .foregroundStyle(isLast ? Color.rsInk : Color.rsInk2)
                            .frame(height: 10)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
    }

    private func barHeight(_ value: Double?, lo: Double, hi: Double, available: CGFloat) -> CGFloat {
        guard let value else { return 3 }
        let t = (value - lo) / (hi - lo)
        return max(3, CGFloat(min(max(t, 0), 1)) * max(available, 3))
    }
}

struct TodayMediumView: View {
    var summary: Summary

    var body: some View {
        HStack(alignment: .top, spacing: 14) {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 10) {
                    ScoreColumn(label: "Readiness", score: summary.scores.readiness, color: .rsRecovery)
                    ScoreColumn(label: "Sleep", score: summary.scores.sleep, color: .rsSleep)
                    ScoreColumn(label: "Activity", score: summary.scores.activity, color: .rsActivity)
                }
                Spacer(minLength: 6)
                Text(summary.headline)
                    .font(.system(size: 11.5))
                    .foregroundStyle(Color.rsInk2)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("Readiness, 7 days")
                    .font(.system(size: 10, weight: .medium))
                    .foregroundStyle(Color.rsInk2)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                WeekBars(values: summary.week.readiness, labels: summary.week.labels, color: .rsRecovery)
                Stat(label: "Slept", value: summary.sleep.text)
            }
            .frame(width: 96)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Home Screen, small: last night

struct SleepSmallView: View {
    var summary: Summary

    private var fraction: CGFloat {
        guard let m = summary.sleep.minutes, summary.sleep.needMinutes > 0 else { return 0 }
        return CGFloat(min(max(m / summary.sleep.needMinutes, 0), 1))
    }

    private var debtLine: String {
        guard let debt = summary.sleep.debtMinutes else { return "" }
        return debt < 15 ? "No sleep debt" : "\(durationText(debt)) owed"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Last night")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(Color.rsInk2)
            Spacer(minLength: 4)
            Text(summary.sleep.text)
                .font(.system(size: 31, weight: .semibold, design: .rounded))
                .foregroundStyle(Color.rsInk)
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text("of \(durationText(summary.sleep.needMinutes)) needed")
                .font(.system(size: 11))
                .foregroundStyle(Color.rsInk2)
                .lineLimit(1)
            Spacer(minLength: 6)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.rsTrack)
                    Capsule().fill(Color.rsSleep).frame(width: max(8, geo.size.width * fraction))
                }
            }
            .frame(height: 8)
            Spacer(minLength: 6)
            HStack {
                Text(debtLine)
                Spacer(minLength: 4)
                Text("Score \(scoreText(summary.scores.sleep.value))")
            }
            .font(.system(size: 11, weight: .medium))
            .foregroundStyle(Color.rsInk2)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Lock Screen

struct LockCircularView: View {
    var summary: Summary

    var body: some View {
        ZStack {
            Dial(value: summary.scores.readiness.value, color: .primary, track: Color.primary.opacity(0.25), lineWidth: 5)
            Text(scoreText(summary.scores.readiness.value))
                .font(.system(size: 20, weight: .semibold, design: .rounded))
                .monospacedDigit()
            VStack {
                Spacer()
                Image(systemName: "bolt.heart.fill")
                    .font(.system(size: 8))
            }
            .padding(.bottom, 1)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Readiness \(scoreText(summary.scores.readiness.value))")
    }
}

struct LockRectangularView: View {
    var summary: Summary

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("Readiness \(scoreText(summary.scores.readiness.value))")
                .font(.system(size: 15, weight: .semibold, design: .rounded))
            Text("Slept \(summary.sleep.text)")
                .font(.system(size: 13))
            if let hrv = summary.vital("hrv") {
                Text("\(hrv.label) \(hrv.text)")
                    .font(.system(size: 13))
                    .opacity(0.8)
            }
        }
        .monospacedDigit()
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

func lockInlineText(_ summary: Summary) -> String {
    "Readiness \(scoreText(summary.scores.readiness.value)), slept \(summary.sleep.text)"
}

// MARK: - Nothing to show yet

struct WidgetMessageView: View {
    var title: String
    var message: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(Color.rsInk)
            Text(message)
                .font(.system(size: 12))
                .foregroundStyle(Color.rsInk2)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
