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
            WebContainer(model: model)
                .ignoresSafeArea()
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
