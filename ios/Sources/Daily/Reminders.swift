import Foundation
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

    // Makes the waiting notifications exactly `list`. Returns false when notifications are not allowed.
    // iOS asks for permission the first time there is something to schedule.
    @MainActor static func replaceAll(with list: [Reminder]) async -> Bool {
        latest += 1
        let mine = latest
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        if list.isEmpty { return true }
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return false }
        for r in list {
            // A newer list (say, Stop was tapped) replaced this one while we waited.
            guard mine == latest else { return true }
            let seconds = r.at.timeIntervalSinceNow
            guard seconds > 0 else { continue }
            let content = UNMutableNotificationContent()
            content.title = r.title
            content.body = r.body
            content.sound = .default
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
            do { try await center.add(UNNotificationRequest(identifier: r.id, content: content, trigger: trigger)) } catch { return false }
            if mine != latest { center.removePendingNotificationRequests(withIdentifiers: [r.id]) }
        }
        return true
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
