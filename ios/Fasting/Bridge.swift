import ActivityKit
import Foundation
import UIKit
import UserNotifications
import WebKit
import WidgetKit

/// Messages from the web app (public/js/native.js). Each one gets a reply, which the web app
/// receives as the result of its postMessage promise.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    weak var webView: WKWebView?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard let body = message.body as? [String: Any], let type = body["type"] as? String else {
            return (nil, "Bad message")
        }
        switch type {
        case "state":
            // Taps on widgets that the web app hasn't recorded yet win: hand them over first,
            // and the web app sends its state again once it has applied them.
            if !SharedStore.pendingActions.isEmpty { deliverPendingActions(); return (["ok": true, "deferred": true], nil) }
            await updateFast(body)
            return (["ok": true], nil)
        case "reminders":
            return (await Reminders.schedule(body), nil)
        case "widgets":
            if !SharedStore.pendingActions.isEmpty { deliverPendingActions(); return (["ok": true, "deferred": true], nil) }
            updateWidgets(body["data"])
            return (["ok": true], nil)
        case "pendingActions":
            return (takePendingActions(), nil)
        case "health":
            return (await Health.handle(body), nil)
        case "haptic":
            // Light tick as a finger slides across the tab bar.
            UISelectionFeedbackGenerator().selectionChanged()
            return (["ok": true], nil)
        case "biometrics":
            return (await Biometrics.handle(body), nil)
        case "appLock":
            PrivacyCover.enabled = body["on"] as? Bool ?? false
            return (["ok": true], nil)
        case "theme":
            Appearance.set(body["value"] as? String)
            return (["ok": true], nil)
        case "shareImage":
            return (await ShareSheet.present(body), nil)
        case "shareFile":
            return (await ShareSheet.shareFile(body), nil)
        default:
            return (nil, "Unknown message \(type)")
        }
    }

    // MARK: Fast state -> Live Activity and widgets

    private func updateFast(_ body: [String: Any]) async {
        let previous = SharedStore.activeFast
        var fast: SharedStore.ActiveFast?
        if let f = body["activeFast"] as? [String: Any],
           let id = f["id"] as? String,
           let start = f["start"] as? Double,
           let goal = f["goalHours"] as? Double {
            fast = .init(id: id, start: Date(timeIntervalSince1970: start / 1000), goalHours: goal)
        }
        SharedStore.activeFast = fast
        SharedStore.lastEnd = (body["lastEnd"] as? Double).map { Date(timeIntervalSince1970: $0 / 1000) }
        if previous != fast {
            WidgetCenter.shared.reloadAllTimelines()
            if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
        }
        await LiveActivities.sync(with: fast)
    }

    // MARK: Today's numbers -> Home Screen widgets

    private func updateWidgets(_ raw: Any?) {
        guard let raw, JSONSerialization.isValidJSONObject(raw),
              let json = try? JSONSerialization.data(withJSONObject: raw),
              let data = try? JSONDecoder().decode(WidgetData.self, from: json) else { return }
        // updatedAt changes every time, so compare without it.
        var old = SharedStore.widgetData
        old?.updatedAt = data.updatedAt
        SharedStore.widgetData = data
        if old != data {
            WidgetCenter.shared.reloadAllTimelines()
            if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
        }
    }

    // MARK: Widget, Lock Screen and Control Center taps -> web app

    private func takePendingActions() -> [[String: Any]] {
        let actions = SharedStore.pendingActions
        SharedStore.pendingActions = []
        return actions.map { a in
            var out: [String: Any] = ["type": a.type, "id": a.id, "at": a.at.timeIntervalSince1970 * 1000]
            if let ml = a.ml { out["ml"] = ml }
            if let hours = a.hours { out["hours"] = hours }
            return out
        }
    }

    func deliverPendingActions() {
        guard let webView, !SharedStore.pendingActions.isEmpty else { return }
        for action in takePendingActions() {
            guard let data = try? JSONSerialization.data(withJSONObject: action),
                  let json = String(data: data, encoding: .utf8) else { continue }
            webView.evaluateJavaScript("dispatchEvent(new CustomEvent('native-action', { detail: \(json) }))")
        }
    }
}

enum LiveActivities {
    /// Start, update or end the Lock Screen Live Activity so it matches the running fast.
    static func sync(with fast: SharedStore.ActiveFast?) async {
        let running = Activity<FastActivityAttributes>.activities
        for activity in running where activity.attributes.fastId != fast?.id {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
        guard let fast else { return }
        let state = FastActivityAttributes.ContentState(start: fast.start, goal: fast.goal, goalHours: fast.goalHours, ended: nil)
        // Marked stale at the goal so the Lock Screen view re-renders to "Goal reached".
        let content = ActivityContent(state: state, staleDate: fast.goal)
        if let existing = running.first(where: { $0.attributes.fastId == fast.id }) {
            if existing.content.state != state { await existing.update(content) }
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        _ = try? Activity.request(attributes: FastActivityAttributes(fastId: fast.id), content: content, pushType: nil)
    }
}

enum Reminders {
    /// Replace all scheduled reminders with the web app's list. Returns { granted, scheduled }.
    static func schedule(_ body: [String: Any]) async -> [String: Any] {
        let center = UNUserNotificationCenter.current()
        var settings = await center.notificationSettings()
        if settings.authorizationStatus == .notDetermined, body["ask"] as? Bool == true {
            _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
            settings = await center.notificationSettings()
        }
        let granted = [.authorized, .provisional, .ephemeral].contains(settings.authorizationStatus)
        center.removeAllPendingNotificationRequests()
        guard granted else { return ["granted": false, "scheduled": 0] }

        let jobs = (body["jobs"] as? [[String: Any]] ?? []).prefix(60) // iOS keeps at most 64
        var count = 0
        for (i, job) in jobs.enumerated() {
            guard let at = job["at"] as? Double else { continue }
            let date = Date(timeIntervalSince1970: at / 1000)
            guard date > .now else { continue }
            let content = UNMutableNotificationContent()
            content.title = job["title"] as? String ?? "Funga"
            content.body = job["body"] as? String ?? ""
            content.sound = .default
            content.threadIdentifier = job["tag"] as? String ?? "fast"
            let parts = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
            let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
            try? await center.add(UNNotificationRequest(identifier: "job-\(i)-\(Int(at))", content: content, trigger: trigger))
            count += 1
        }
        return ["granted": true, "scheduled": count]
    }
}

/// Light / Dark / Match system, chosen on the web app's You page. Saved so the next launch
/// starts in the right mode before the web app has loaded.
@MainActor
enum Appearance {
    private static let key = "theme"

    static func set(_ value: String?) {
        UserDefaults.standard.set(value ?? "system", forKey: key)
        applySaved()
    }

    static func applySaved() {
        let style: UIUserInterfaceStyle
        switch UserDefaults.standard.string(forKey: key) {
        case "light": style = .light
        case "dark", "dim": style = .dark
        default: style = .unspecified
        }
        for case let scene as UIWindowScene in UIApplication.shared.connectedScenes {
            for window in scene.windows { window.overrideUserInterfaceStyle = style }
        }
    }
}
