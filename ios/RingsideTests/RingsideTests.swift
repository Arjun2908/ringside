import SwiftUI
import XCTest
@testable import Ringside

final class SummaryDecodingTests: XCTestCase {
    /// summary.json is real output of the server's /api/widget/summary for the built-in sample person.
    func testDecodesWhatTheServerSends() throws {
        let summary = try Fixture.summary()
        XCTAssertEqual(summary.v, 1)
        XCTAssertFalse(summary.empty)
        XCTAssertNotNil(summary.scores.readiness.value)
        XCTAssertEqual(summary.week.readiness.count, 7)
        XCTAssertEqual(summary.week.labels.count, 7)
        XCTAssertNotNil(summary.vital("hrv"))
        XCTAssertTrue(summary.sleep.text.contains("h "))
    }

    func testDecodesAnEmptyAccount() throws {
        let json = """
        {"v":1,"name":"New","generatedAt":"2026-01-01T00:00:00.000Z","empty":true,"day":null,"dayLabel":"",
         "headline":"Your history is on its way.","scores":{"readiness":{"value":null,"delta":null,"verdict":0},
         "sleep":{"value":null,"delta":null,"verdict":0},"activity":{"value":null,"delta":null,"verdict":0}},
         "sleep":{"minutes":null,"text":"–","needMinutes":450,"debtMinutes":null},"vitals":[],
         "week":{"labels":[],"readiness":[],"sleepMinutes":[]},"battery":null}
        """
        let summary = try JSONDecoder().decode(Summary.self, from: Data(json.utf8))
        XCTAssertTrue(summary.empty)
        XCTAssertNil(summary.day)
        XCTAssertNil(summary.battery)
        XCTAssertEqual(scoreText(summary.scores.readiness.value), "–")
    }

    func testDecodesGapsInTheWeek() throws {
        let week = try JSONDecoder().decode(Summary.Week.self, from: Data(#"{"labels":["Mon","Tue"],"readiness":[80,null],"sleepMinutes":[null,400]}"#.utf8))
        XCTAssertEqual(week.readiness, [80, nil])
        XCTAssertEqual(week.sleepMinutes, [nil, 400])
    }
}

final class FormattingTests: XCTestCase {
    func testDurations() {
        XCTAssertEqual(durationText(430), "7h 10m")
        XCTAssertEqual(durationText(65), "1h 05m")
        XCTAssertEqual(durationText(nil), "–")
    }

    func testDeltas() {
        XCTAssertEqual(deltaText(3.4), "+3 vs normal")
        XCTAssertEqual(deltaText(-4), "−4 vs normal")
        XCTAssertEqual(deltaText(0.2), "on your normal")
        XCTAssertEqual(deltaText(nil), "")
    }
}

final class DeepLinkTests: XCTestCase {
    func testRoundTrip() {
        XCTAssertEqual(Config.path(fromDeepLink: Config.deepLink("/sleep")), "/sleep")
        XCTAssertEqual(Config.path(fromDeepLink: URL(string: "ringside://open")!), "/")
    }

    func testOnlyEverAPathOnOurSite() {
        XCTAssertNil(Config.path(fromDeepLink: URL(string: "https://example.com/sleep")!))
        XCTAssertEqual(Config.path(fromDeepLink: URL(string: "ringside://open?path=//evil.example/x")!), "/")
        XCTAssertEqual(Config.path(fromDeepLink: URL(string: "ringside://open?path=https://evil.example")!), "/")
    }
}

final class TabTests: XCTestCase {
    func testEveryPageHasAHomeTab() {
        XCTAssertEqual(AppTab.forPath("/"), .today)
        XCTAssertEqual(AppTab.forPath("/sleep?range=30"), .body)
        XCTAssertEqual(AppTab.forPath("/heart"), .body)
        XCTAssertEqual(AppTab.forPath("/lab"), .insights)
        XCTAssertEqual(AppTab.forPath("/together"), .together)
        XCTAssertEqual(AppTab.forPath("/ring"), .you)
        XCTAssertEqual(AppTab.forPath("/settings"), .you)
        XCTAssertEqual(AppTab.forPath("/sleepless"), .today) // a prefix has to match a whole segment
        XCTAssertEqual(AppTab.allCases.map(\.rootPath), ["/", "/body", "/insights", "/together", "/you"])
    }
}

/// Renders every widget layout to a PNG so the design can be checked without a Home Screen.
final class WidgetSnapshotTests: XCTestCase {
    @MainActor
    func testRenderWidgets() throws {
        let summary = try Fixture.summary()
        let dir = try Snapshot.directory()

        try Snapshot.write(home(TodaySmallView(summary: summary), tint: .rsRecovery, size: CGSize(width: 170, height: 170)), "today-small", to: dir)
        try Snapshot.write(home(TodayMediumView(summary: summary), tint: .rsRecovery, size: CGSize(width: 364, height: 170)), "today-medium", to: dir)
        try Snapshot.write(home(SleepSmallView(summary: summary), tint: .rsSleep, size: CGSize(width: 170, height: 170)), "sleep-small", to: dir)
        try Snapshot.write(home(WidgetMessageView(title: "Ringside", message: "Open the app and sign in to fill this in."), tint: .rsRecovery, size: CGSize(width: 170, height: 170)), "signed-out-small", to: dir)

        var rough = summary
        rough.scores.readiness = Summary.Score(value: 58, delta: -19, verdict: -1)
        rough.sleep = Summary.Sleep(minutes: 312, text: "5h 12m", needMinutes: 450, debtMinutes: 395)
        try Snapshot.write(home(TodaySmallView(summary: rough), tint: .rsRecovery, size: CGSize(width: 170, height: 170)), "today-small-rough-night", to: dir)
        try Snapshot.write(home(SleepSmallView(summary: rough), tint: .rsSleep, size: CGSize(width: 170, height: 170)), "sleep-small-rough-night", to: dir)

        try Snapshot.write(lock(LockCircularView(summary: summary), size: CGSize(width: 76, height: 76)), "lock-circular", to: dir)
        try Snapshot.write(lock(LockRectangularView(summary: summary), size: CGSize(width: 172, height: 76)), "lock-rectangular", to: dir)
        try Snapshot.write(lock(Text(lockInlineText(summary)).font(.system(size: 15, weight: .medium)), size: CGSize(width: 260, height: 30)), "lock-inline", to: dir)
        try Snapshot.write(SplashView().frame(width: 393, height: 500).background(Color.rsBackground), "splash", to: dir)

        print("SNAPSHOT_DIR_USED=\(dir.path)")
        let made = try FileManager.default.contentsOfDirectory(atPath: dir.path).filter { $0.hasSuffix(".png") }
        XCTAssertGreaterThanOrEqual(made.count, 10)
    }

    /// A Home Screen widget: content inside the system's margins on the tinted backdrop.
    private func home<V: View>(_ view: V, tint: Color, size: CGSize) -> some View {
        view
            .padding(16)
            .frame(width: size.width, height: size.height)
            .background(WidgetBackdrop(tint: tint))
            .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            .environment(\.colorScheme, .dark)
    }

    /// A Lock Screen widget: light ink over a dark wallpaper stand-in.
    private func lock<V: View>(_ view: V, size: CGSize) -> some View {
        view
            .foregroundStyle(Color.white)
            .padding(6)
            .frame(width: size.width, height: size.height)
            .background(Color(hex: 0x1B2233))
            .environment(\.colorScheme, .dark)
    }
}

enum Fixture {
    static func summary() throws -> Summary {
        let bundle = Bundle(for: SummaryDecodingTests.self)
        let url = try XCTUnwrap(bundle.url(forResource: "summary", withExtension: "json"), "summary.json is missing from the test bundle")
        return try JSONDecoder().decode(Summary.self, from: Data(contentsOf: url))
    }
}

enum Snapshot {
    /// SNAPSHOT_DIR if the runner passed one (TEST_RUNNER_SNAPSHOT_DIR on the xcodebuild side), else a temp folder.
    static func directory() throws -> URL {
        let fm = FileManager.default
        if let wanted = ProcessInfo.processInfo.environment["SNAPSHOT_DIR"], !wanted.isEmpty {
            let url = URL(fileURLWithPath: wanted, isDirectory: true)
            if (try? fm.createDirectory(at: url, withIntermediateDirectories: true)) != nil, fm.isWritableFile(atPath: url.path) {
                return url
            }
        }
        let url = fm.temporaryDirectory.appendingPathComponent("ringside-snapshots", isDirectory: true)
        try fm.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    @MainActor
    static func write<V: View>(_ view: V, _ name: String, to dir: URL) throws {
        let renderer = ImageRenderer(content: view)
        renderer.scale = 3
        let image = try XCTUnwrap(renderer.uiImage, "could not render \(name)")
        let data = try XCTUnwrap(image.pngData())
        try data.write(to: dir.appendingPathComponent("\(name).png"))
    }
}
