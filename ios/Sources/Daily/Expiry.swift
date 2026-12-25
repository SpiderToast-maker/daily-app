import Foundation
import UserNotifications

// With a free Apple ID the app stops opening 7 days after it was installed. These notifications ask for
// a reinstall in time (see ios/REINSTALL.md). The date comes from the profile the app was signed with,
// so every reinstall moves them: they are set again each time the app opens.
enum Expiry {
    static let prefix = "expiry-"
    private static let key = "expiryMinutes"
    // How long before the end to warn, chosen in Settings. Kept on the phone, so it also holds after a reinstall.
    static var minutesBefore: [Int] {
        get { UserDefaults.standard.array(forKey: key) as? [Int] ?? [12 * 60, 6 * 60, 2 * 60, 5] }
        set { UserDefaults.standard.set(newValue.filter { $0 > 0 && $0 < 7 * 24 * 60 }, forKey: key) }
    }

    static var date: Date? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url),
              let from = data.range(of: Data("<?xml".utf8)),
              let to = data.range(of: Data("</plist>".utf8), in: from.lowerBound..<data.endIndex),
              let plist = try? PropertyListSerialization.propertyList(from: data[from.lowerBound..<to.upperBound], format: nil) as? [String: Any]
        else { return nil }
        return plist["ExpirationDate"] as? Date
    }

    // For Settings in the page: when the app stops, whether notifications are allowed, how many warnings wait.
    static func status() async -> [String: Any] {
        await schedule()
        let center = UNUserNotificationCenter.current()
        let allowed = await center.notificationSettings().authorizationStatus == .authorized
        let waiting = await center.pendingNotificationRequests().filter { $0.identifier.hasPrefix(prefix) }.count
        return ["end": (date?.timeIntervalSince1970 ?? 0) * 1000, "allowed": allowed, "waiting": waiting, "minutes": minutesBefore]
    }

    // A real notification 5 seconds from now, to see and hear that they work.
    static func test() async -> Bool {
        let center = UNUserNotificationCenter.current()
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return false }
        let content = UNMutableNotificationContent()
        content.title = "Ripple notifications work"
        content.body = "You will get one like this before the app stops working."
        content.sound = .default
        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 5, repeats: false)
        return (try? await center.add(UNNotificationRequest(identifier: "test", content: content, trigger: trigger))) != nil
    }

    static func schedule() async {
        let center = UNUserNotificationCenter.current()
        guard let end = date, (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return }
        let old = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(prefix) }
        center.removePendingNotificationRequests(withIdentifiers: old)
        for m in minutesBefore {
            let seconds = end.addingTimeInterval(-Double(m) * 60).timeIntervalSinceNow
            guard seconds > 0 else { continue }
            let content = UNMutableNotificationContent()
            content.title = "Ripple stops working in \(m < 60 ? "\(m) minutes" : m == 60 ? "1 hour" : "\(m / 60) hours")"
            content.body = "Connect the iPhone to the laptop, unlock it and tell any agent: reinstall Ripple. Your data stays."
            content.sound = .default
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
            try? await center.add(UNNotificationRequest(identifier: "\(prefix)\(m)", content: content, trigger: trigger))
        }
    }
}
