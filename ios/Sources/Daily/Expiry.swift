import Foundation
import UserNotifications

// With a free Apple ID the app stops opening 7 days after it was installed. These notifications ask for
// a reinstall in time (see ios/REINSTALL.md). The date comes from the profile the app was signed with,
// so every reinstall moves them: they are set again each time the app opens.
enum Expiry {
    static let prefix = "expiry-"
    private static let minutesBefore = [12 * 60, 6 * 60, 2 * 60, 5]

    static var date: Date? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let data = try? Data(contentsOf: url),
              let from = data.range(of: Data("<?xml".utf8)),
              let to = data.range(of: Data("</plist>".utf8), in: from.lowerBound..<data.endIndex),
              let plist = try? PropertyListSerialization.propertyList(from: data[from.lowerBound..<to.upperBound], format: nil) as? [String: Any]
        else { return nil }
        return plist["ExpirationDate"] as? Date
    }

    static func schedule() async {
        let center = UNUserNotificationCenter.current()
        guard let end = date, (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return }
        center.removePendingNotificationRequests(withIdentifiers: minutesBefore.map { "\(prefix)\($0)" })
        for m in minutesBefore {
            let seconds = end.addingTimeInterval(-Double(m) * 60).timeIntervalSinceNow
            guard seconds > 0 else { continue }
            let content = UNMutableNotificationContent()
            content.title = "Ripple stops working in \(m < 60 ? "\(m) minutes" : "\(m / 60) hours")"
            content.body = "Connect the iPhone to the laptop, unlock it and tell any agent: reinstall Ripple. Your data stays."
            content.sound = .default
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)
            try? await center.add(UNNotificationRequest(identifier: "\(prefix)\(m)", content: content, trigger: trigger))
        }
    }
}
