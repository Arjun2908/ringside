import SwiftUI

extension Color {
    init(hex: UInt32, opacity: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: opacity
        )
    }

    // The same palette as the web app's dark theme.
    static let rsBackground = Color(hex: 0x080B12)
    static let rsCard = Color(hex: 0x131824)
    static let rsInk = Color(hex: 0xF1F3F7)
    static let rsInk2 = Color(hex: 0xA9B0C0)
    static let rsTrack = Color(hex: 0xFFFFFF, opacity: 0.10)
    static let rsRecovery = Color(hex: 0x00A888)
    static let rsSleep = Color(hex: 0x9887EF)
    static let rsActivity = Color(hex: 0xE76624)
    static let rsWarn = Color(hex: 0xF2A600)
    static let rsLightBackground = Color(hex: 0xF4F5F8)
}

/// The tinted backdrop behind Home Screen widgets, echoing the app's "atmosphere".
struct WidgetBackdrop: View {
    var tint: Color = .rsSleep

    var body: some View {
        ZStack {
            Color.rsCard
            RadialGradient(colors: [tint.opacity(0.34), .clear], center: .topLeading, startRadius: 0, endRadius: 220)
            RadialGradient(colors: [Color.rsActivity.opacity(0.14), .clear], center: .bottomTrailing, startRadius: 0, endRadius: 200)
        }
    }
}
