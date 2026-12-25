import CryptoKit
import SwiftUI
import UniformTypeIdentifiers
import UserNotifications
import WebKit

// Serves the bundled web files at daily://app/... so ES modules and fetch() work, and so the page
// has one fixed origin: its localStorage (all of Cristi's data) stays put across app updates.
// Never change the scheme or host, or the app opens with empty storage.
let appScheme = "daily"
let appStart = URL(string: "daily://app/index.html")!

final class BundleSchemeHandler: NSObject, WKURLSchemeHandler {
    private let root: URL = Bundle.module.resourceURL!.appendingPathComponent("Web")

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(root.standardizedFileURL.path + "/"),
              let data = try? Data(contentsOf: file) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: [:])!)
            task.didFinish()
            return
        }
        let mime = UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let type = file.pathExtension == "js" ? "text/javascript" : mime
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": type, "Content-Length": "\(data.count)",
                                                       "Cache-Control": "no-cache"])!)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

struct WebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BundleSchemeHandler(), forURLScheme: appScheme)
        config.websiteDataStore = .default() // persistent: localStorage survives restarts
        config.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "daily")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never // the page handles safe areas (viewport-fit=cover)
        web.allowsBackForwardNavigationGestures = false
        web.load(URLRequest(url: appStart))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
        // Links to other apps (shortcuts://, maps, http) open outside; only daily:// loads in the view.
        func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { return decisionHandler(.cancel) }
            if url.scheme == appScheme || url.scheme == "about" || url.scheme == "blob" { return decisionHandler(.allow) }
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        }

        // window.open(url, '_blank')
        func webView(_ web: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction,
                     windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url { UIApplication.shared.open(url) }
            return nil
        }

        // A blank screen after iOS kills the web process: reload it.
        func webViewWebContentProcessDidTerminate(_ web: WKWebView) { web.load(URLRequest(url: appStart)) }

        // alert / confirm / prompt: without these WKWebView shows nothing and confirm() returns false.
        func webView(_ web: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
            present(a, or: completionHandler)
        }

        func webView(_ web: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
            let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
            present(a, or: { completionHandler(false) })
        }

        func webView(_ web: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (String?) -> Void) {
            let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
            a.addTextField { $0.text = defaultText }
            a.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(nil) })
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(a.textFields?.first?.text) })
            present(a, or: { completionHandler(nil) })
        }

        // Messages from js/lib/native.js; the reply resolves the promise in the page.
        func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
            let body = message.body as? [String: Any] ?? [:]
            switch body["action"] as? String {
            case "saveFile":
                guard let name = body["name"] as? String, let text = body["text"] as? String else { return replyHandler(nil, "bad message") }
                share(name: name, text: text, done: replyHandler)
            case "reminders":
                let list = (body["list"] as? [[String: Any]] ?? []).compactMap(Reminder.init)
                Task { @MainActor in replyHandler(await Reminders.replaceAll(with: list), nil) }
            case "expiry":
                Task { @MainActor in replyHandler(await Expiry.status(), nil) }
            case "setWarnings":
                Expiry.minutesBefore = (body["minutes"] as? [NSNumber] ?? []).map(\.intValue)
                Task { @MainActor in replyHandler(await Expiry.status(), nil) }
            case "testNotification":
                Task { @MainActor in replyHandler(await Expiry.test(), nil) }
            case "theme": // read by DailyApp
                UserDefaults.standard.set(body["light"] as? Bool ?? false, forKey: "themeLight")
                UserDefaults.standard.set(body["bg"] as? String ?? "#000000", forKey: "themeBg")
                replyHandler(true, nil)
            case "sha256":
                guard let text = body["text"] as? String else { return replyHandler(nil, "bad message") }
                replyHandler(SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined(), nil)
            default:
                replyHandler(nil, "unknown action")
            }
        }

        // Backups: the share sheet (Save to Files, AirDrop, ...). Replies false when cancelled.
        private func share(name: String, text: String, done: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
            do { try text.write(to: url, atomically: true, encoding: .utf8) } catch { return done(nil, error.localizedDescription) }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, completed, _, _ in done(completed, nil) }
            if let top = topController(), let pop = sheet.popoverPresentationController { // iPad
                pop.sourceView = top.view
                pop.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.maxY, width: 0, height: 0)
            }
            present(sheet, or: { done(false, nil) })
        }

        private func topController() -> UIViewController? {
            let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
            var top = scene?.windows.first { $0.isKeyWindow }?.rootViewController
            while let next = top?.presentedViewController { top = next }
            return top
        }

        private func present(_ vc: UIViewController, or fallback: () -> Void) {
            guard let top = topController() else { return fallback() }
            top.present(vc, animated: true)
        }
    }
}
