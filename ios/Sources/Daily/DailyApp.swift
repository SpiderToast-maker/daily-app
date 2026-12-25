import SwiftUI
import UserNotifications

// The whole app is the Daily web app, bundled and run offline in a WKWebView (see WebView.swift).
@main
struct DailyApp: App {
    @Environment(\.scenePhase) private var phase
    // Set by the page (action "theme"); kept so the next launch starts in the right colour.
    @AppStorage("themeLight") private var light = false
    @AppStorage("themeBg") private var bg = "#000000"

    init() { UNUserNotificationCenter.current().delegate = NotificationDelegate.shared }

    var body: some Scene {
        WindowGroup {
            WebView()
                .ignoresSafeArea()
                .background(Color(hex: bg).ignoresSafeArea())
                .preferredColorScheme(light ? .light : .dark)
        }
        .onChange(of: phase, initial: true) { _, now in
            if now == .active { Task { await Expiry.schedule() } }
        }
    }
}

extension Color {
    init(hex: String) {
        let v = UInt32(hex.dropFirst(), radix: 16) ?? 0
        self.init(red: Double(v >> 16 & 255) / 255, green: Double(v >> 8 & 255) / 255, blue: Double(v & 255) / 255)
    }
}
