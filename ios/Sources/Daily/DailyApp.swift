import SwiftUI
import UserNotifications

// The whole app is the Daily web app, bundled and run offline in a WKWebView (see WebView.swift).
@main
struct DailyApp: App {
    init() { UNUserNotificationCenter.current().delegate = NotificationDelegate.shared }

    var body: some Scene {
        WindowGroup {
            WebView()
                .ignoresSafeArea()
                .background(Color(red: 0x16 / 255, green: 0x16 / 255, blue: 0x16 / 255))
                .preferredColorScheme(.dark)
        }
    }
}
