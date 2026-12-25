import ActivityKit
import AlarmKit
import Foundation
import SwiftUI
import UserNotifications

struct Reminder: Sendable {
    let id: String, title: String, body: String, at: Date

    init?(_ o: [String: Any]) {
        guard let id = o["id"] as? String, let title = o["title"] as? String,
              let ms = (o["at"] as? NSNumber)?.doubleValue else { return nil }
        self.id = id
        self.title = title
        self.body = o["body"] as? String ?? ""
        self.at = Date(timeIntervalSince1970: ms / 1000)
    }
}

enum Reminders {
    @MainActor private static var latest = 0

    // Makes the waiting reminders exactly `list`. Returns false when iPhone allows neither alarms nor
    // notifications. iOS asks for permission the first time there is something to schedule.
    @MainActor static func replaceAll(with list: [Reminder]) async -> Bool {
        latest += 1
        let mine = latest
        if #available(iOS 26.1, *) { Alarms.cancelAll() }
        let center = UNUserNotificationCenter.current()
        let old = await center.pendingNotificationRequests().map(\.identifier).filter { !$0.hasPrefix(Expiry.prefix) }
        guard mine == latest else { return true }
        center.removePendingNotificationRequests(withIdentifiers: old)
        if list.isEmpty { return true }

        // An alarm rings until it is stopped, also in silent mode and Focus. A notification does not,
        // so it is only used when alarms are not allowed.
        var useAlarms = false
        if #available(iOS 26.1, *) { useAlarms = await Alarms.allowed() }
        if !useAlarms {
            guard (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) == true else { return false }
        }
        for r in list where r.at > Date() {
            // A newer list (say, Stop was tapped) replaced this one while we waited.
            guard mine == latest else { return true }
            do {
                if #available(iOS 26.1, *), useAlarms {
                    let id = try await Alarms.schedule(r)
                    if mine != latest { try? AlarmManager.shared.cancel(id: id) }
                } else {
                    try await notify(r)
                    if mine != latest { UNUserNotificationCenter.current().removePendingNotificationRequests(withIdentifiers: [r.id]) }
                }
            } catch { return false }
        }
        return true
    }

    private static func notify(_ r: Reminder) async throws {
        let content = UNMutableNotificationContent()
        content.title = r.title
        content.body = r.body
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(1, r.at.timeIntervalSinceNow), repeats: false)
        try await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: r.id, content: content, trigger: trigger))
    }
}

@available(iOS 26.0, *)
struct SessionAlarm: AlarmMetadata {}

@available(iOS 26.1, *)
enum Alarms {
    static func allowed() async -> Bool {
        (try? await AlarmManager.shared.requestAuthorization()) == .authorized
    }

    static func cancelAll() {
        for a in (try? AlarmManager.shared.alarms) ?? [] { try? AlarmManager.shared.cancel(id: a.id) }
    }

    static func schedule(_ r: Reminder) async throws -> UUID {
        let id = UUID()
        let alert = AlarmPresentation.Alert(title: "\(r.title)")
        let attributes = AlarmAttributes<SessionAlarm>(presentation: AlarmPresentation(alert: alert), tintColor: .blue)
        _ = try await AlarmManager.shared.schedule(id: id, configuration: .alarm(schedule: .fixed(r.at), attributes: attributes, sound: .default))
        return id
    }
}

// Shows the notification also while Daily is open.
final class NotificationDelegate: NSObject, UNUserNotificationCenterDelegate, Sendable {
    static let shared = NotificationDelegate()

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
                                withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .sound])
    }
}
