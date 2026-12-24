import SwiftUI
import WidgetKit

@main
struct RingsideApp: App {
    @StateObject private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(model)
                .preferredColorScheme(model.colorScheme)
                .onOpenURL { model.open(deepLink: $0) }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .active: model.becameActive()
            case .background: model.wentToBackground()
            default: break
            }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var model: AppModel

    var body: some View {
        ZStack {
            model.backgroundColor.ignoresSafeArea()
            Group {
                if model.signedIn {
                    MainTabs(model: model)
                } else {
                    // Signed out there is one page (sign-in), so no tab bar.
                    WebContainer(model: model, tab: .today)
                        .ignoresSafeArea()
                }
            }
            .opacity(model.hasLoadedOnce ? 1 : 0)
            if let problem = model.problem {
                ProblemView(message: problem) { model.retry() }
            } else if !model.hasLoadedOnce {
                SplashView()
            }
        }
        .animation(.easeOut(duration: 0.25), value: model.hasLoadedOnce)
        .sheet(item: $model.sharedFile) { file in
            ShareSheet(items: [file.url])
        }
    }
}

/// The system tab bar. On iOS 26 it is Liquid Glass and floats over the page; each tab keeps
/// its own web view, so switching back returns to where you were.
struct MainTabs: View {
    @ObservedObject var model: AppModel

    var body: some View {
        TabView(selection: model.tabSelection) {
            ForEach(AppTab.allCases) { tab in
                WebContainer(model: model, tab: tab)
                    .ignoresSafeArea()
                    .tabItem { Label(tab.title, systemImage: tab.symbol) }
                    .tag(tab)
            }
        }
        .tint(model.colorScheme == .light ? Color.rsBackground : Color.rsInk)
        .sensoryFeedback(.selection, trigger: model.selection)
        .modifier(MinimizingTabBar())
    }
}

/// iOS 26: let the glass tab bar shrink out of the way while the page scrolls down.
private struct MinimizingTabBar: ViewModifier {
    func body(content: Content) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            content.tabBarMinimizeBehavior(.onScrollDown)
        } else {
            content
        }
        #else
        content
        #endif
    }
}

/// Shown for the moment before the first page arrives, so launch never flashes white.
struct SplashView: View {
    var body: some View {
        VStack(spacing: 18) {
            ZStack {
                Dial(value: 62, color: .rsInk, lineWidth: 7)
                Circle()
                    .fill(Color.rsActivity)
                    .frame(width: 11, height: 11)
                    .offset(x: 22, y: -22)
            }
            .frame(width: 64, height: 64)
            Text("Ringside")
                .font(.system(size: 22, weight: .semibold, design: .rounded))
                .foregroundStyle(Color.rsInk)
            ProgressView()
                .tint(Color.rsInk2)
                .padding(.top, 6)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Loading Ringside")
    }
}

struct ProblemView: View {
    var message: String
    var retry: () -> Void

    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "wifi.slash")
                .font(.system(size: 30))
                .foregroundStyle(Color.rsInk2)
            Text("Can't reach Ringside")
                .font(.system(size: 20, weight: .semibold, design: .rounded))
                .foregroundStyle(Color.rsInk)
            Text(message)
                .font(.system(size: 15))
                .foregroundStyle(Color.rsInk2)
                .multilineTextAlignment(.center)
            Button("Try again", action: retry)
                .buttonStyle(.borderedProminent)
                .tint(Color.rsInk)
                .foregroundStyle(Color.rsBackground)
                .padding(.top, 6)
        }
        .padding(32)
    }
}

struct SharedFile: Identifiable {
    let id = UUID()
    let url: URL
}

struct ShareSheet: UIViewControllerRepresentable {
    var items: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: items, applicationActivities: nil)
    }

    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
