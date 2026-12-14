import ActivityKit
import AppIntents
import Foundation
import WidgetKit

/// The "End fast" button on the Lock Screen Live Activity. It runs in the app's process (iOS
/// starts the app in the background if needed), ends the Live Activity right away and leaves a
/// note for the web app, which records the end time the next time it runs.
struct EndFastIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "End fast"
    static var description = IntentDescription("Ends the fast that is running now.")
    static var openAppWhenRun = false

    @Parameter(title: "Fast id")
    var fastId: String

    init() {}
    init(fastId: String) { self.fastId = fastId }

    func perform() async throws -> some IntentResult {
        let now = Date()
        var pending = SharedStore.pendingActions
        pending.append(.init(type: "endFast", id: fastId, at: now))
        SharedStore.pendingActions = pending
        if SharedStore.activeFast?.id == fastId {
            SharedStore.activeFast = nil
            SharedStore.lastEnd = now
        }
        for activity in Activity<FastActivityAttributes>.activities where activity.attributes.fastId == fastId {
            var state = activity.content.state
            state.ended = now
            await activity.end(.init(state: state, staleDate: nil), dismissalPolicy: .after(now.addingTimeInterval(15 * 60)))
        }
        WidgetCenter.shared.reloadAllTimelines()
        NotificationCenter.default.post(name: .fastEndedFromLockScreen, object: nil)
        return .result()
    }
}

extension Notification.Name {
    static let fastEndedFromLockScreen = Notification.Name("fastEndedFromLockScreen")
}
