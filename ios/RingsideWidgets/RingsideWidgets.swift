import SwiftUI
import WidgetKit

struct SummaryEntry: TimelineEntry {
    enum Phase {
        case ready(Summary)
        case signedOut
        case waiting
    }

    let date: Date
    let state: Phase
}

/// Loads the summary with the app's read-only key and refreshes about twice an hour.
struct SummaryProvider: TimelineProvider {
    func placeholder(in context: Context) -> SummaryEntry {
        SummaryEntry(date: Date(), state: .ready(.sample))
    }

    func getSnapshot(in context: Context, completion: @escaping (SummaryEntry) -> Void) {
        if context.isPreview {
            completion(SummaryEntry(date: Date(), state: .ready(SummaryStore.cached ?? .sample)))
        } else {
            completion(current())
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<SummaryEntry>) -> Void) {
        Task {
            var entry = current()
            if SummaryStore.token != nil {
                do {
                    let fresh = try await SummaryStore.fetch()
                    entry = SummaryEntry(date: Date(), state: .ready(fresh))
                } catch SummaryStore.LoadError.signedOut {
                    entry = SummaryEntry(date: Date(), state: .signedOut)
                } catch {
                    // Offline or the server hiccuped: keep showing the last summary.
                }
            }
            let next = Date().addingTimeInterval(30 * 60)
            completion(Timeline(entries: [entry], policy: .after(next)))
        }
    }

    private func current() -> SummaryEntry {
        if SummaryStore.token == nil { return SummaryEntry(date: Date(), state: .signedOut) }
        if let cached = SummaryStore.cached { return SummaryEntry(date: Date(), state: .ready(cached)) }
        return SummaryEntry(date: Date(), state: .waiting)
    }
}

private struct Shell<Content: View>: View {
    @Environment(\.widgetFamily) private var family
    var tint: Color
    var path: String
    @ViewBuilder var content: () -> Content

    private var isLockScreen: Bool {
        switch family {
        case .accessoryCircular, .accessoryRectangular, .accessoryInline: return true
        default: return false
        }
    }

    var body: some View {
        content()
            .containerBackground(for: .widget) {
                if isLockScreen {
                    AccessoryWidgetBackground()
                } else {
                    WidgetBackdrop(tint: tint)
                }
            }
            .widgetURL(Config.deepLink(path))
    }
}

private struct Unavailable: View {
    @Environment(\.widgetFamily) private var family
    var state: SummaryEntry.Phase

    private var message: String {
        if case .signedOut = state { return "Open the app and sign in to fill this in." }
        return "Open the app once to load your latest day."
    }

    var body: some View {
        switch family {
        case .accessoryCircular:
            Image(systemName: "bolt.heart")
                .font(.system(size: 20))
        case .accessoryInline:
            Text("Open Ringside")
        case .accessoryRectangular:
            Text("Open Ringside to sign in")
                .font(.system(size: 13))
        default:
            WidgetMessageView(title: "Ringside", message: message)
        }
    }
}

struct TodayWidgetView: View {
    @Environment(\.widgetFamily) private var family
    var entry: SummaryEntry

    var body: some View {
        Shell(tint: .rsRecovery, path: "/") {
            if case .ready(let summary) = entry.state, !summary.empty {
                switch family {
                case .systemMedium: TodayMediumView(summary: summary)
                case .accessoryCircular: LockCircularView(summary: summary)
                case .accessoryRectangular: LockRectangularView(summary: summary)
                case .accessoryInline: Text(lockInlineText(summary))
                default: TodaySmallView(summary: summary)
                }
            } else {
                Unavailable(state: entry.state)
            }
        }
    }
}

struct SleepWidgetView: View {
    var entry: SummaryEntry

    var body: some View {
        Shell(tint: .rsSleep, path: "/sleep") {
            if case .ready(let summary) = entry.state, !summary.empty {
                SleepSmallView(summary: summary)
            } else {
                Unavailable(state: entry.state)
            }
        }
    }
}

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "RingsideToday", provider: SummaryProvider()) { entry in
            TodayWidgetView(entry: entry)
        }
        .configurationDisplayName("Today")
        .description("Readiness, sleep and activity, read against your own normal.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

struct SleepWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "RingsideSleep", provider: SummaryProvider()) { entry in
            SleepWidgetView(entry: entry)
        }
        .configurationDisplayName("Last night")
        .description("How long you slept against what you need, and what you still owe.")
        .supportedFamilies([.systemSmall])
    }
}

@main
struct RingsideWidgetBundle: WidgetBundle {
    var body: some Widget {
        TodayWidget()
        SleepWidget()
    }
}
