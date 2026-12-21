import ActivityKit
import AppIntents
import Foundation
import WidgetKit

/// What the buttons on widgets, the Lock Screen Live Activity and Control Center do. Each one
/// changes the shared copy at once (so widgets update straight away) and leaves a note for the
/// web app, which records it the next time it runs (public/js/native.js, apply()).
enum FastActions {
    static func end(fastId: String?, at now: Date = .now) async {
        guard let id = fastId ?? SharedStore.activeFast?.id else { return }
        SharedStore.addPending(.init(type: "endFast", id: id, at: now))
        if SharedStore.activeFast?.id == id {
            SharedStore.activeFast = nil
            SharedStore.lastEnd = now
        }
        for activity in Activity<FastActivityAttributes>.activities where activity.attributes.fastId == id {
            var state = activity.content.state
            state.ended = now
            await activity.end(.init(state: state, staleDate: nil), dismissalPolicy: .after(now.addingTimeInterval(15 * 60)))
        }
        changed()
    }

    static func start(at now: Date = .now) async {
        guard SharedStore.activeFast == nil else { return }
        let hours = SharedStore.widgetData?.fastGoalHours ?? 16
        let fast = SharedStore.ActiveFast(id: UUID().uuidString.lowercased(), start: now, goalHours: hours)
        SharedStore.activeFast = fast
        SharedStore.addPending(.init(type: "startFast", id: fast.id, at: now, hours: hours))
        await SharedStore.onFastChanged?(fast)
        changed()
    }

    static func extend(fastId: String, hours: Double = 1) async {
        guard var fast = SharedStore.activeFast, fast.id == fastId else { return }
        fast.goalHours += hours
        SharedStore.activeFast = fast
        SharedStore.addPending(.init(type: "extendFast", id: fastId, at: .now, hours: hours))
        for activity in Activity<FastActivityAttributes>.activities where activity.attributes.fastId == fastId {
            var state = activity.content.state
            state.goalHours = fast.goalHours
            state.goal = fast.goal
            await activity.update(.init(state: state, staleDate: fast.goal))
        }
        changed()
    }

    static func addWater(at now: Date = .now) {
        var data = SharedStore.widgetData ?? .empty
        let ml = data.water.glassMl > 0 ? data.water.glassMl : 250
        if !data.isToday(now) {
            data.day = WidgetData.dayKey(now)
            data.water.ml = 0
            data.kcal.eaten = 0
        }
        data.water.ml += ml
        SharedStore.widgetData = data
        SharedStore.addPending(.init(type: "addWater", id: UUID().uuidString.lowercased(), at: now, ml: ml))
        changed()
    }

    /// A weigh-in from Siri or Shortcuts, in kilograms.
    static func logWeight(kg: Double, at now: Date = .now) {
        guard kg > 0 else { return }
        SharedStore.addPending(.init(type: "addWeight", id: UUID().uuidString.lowercased(), at: now, kg: kg))
        changed()
    }

    private static func changed() {
        WidgetCenter.shared.reloadAllTimelines()
        if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
        NotificationCenter.default.post(name: .pendingActionAdded, object: nil)
    }
}

/// "End fast" on the Live Activity, the Fasting zones widget and Control Center. It runs in the
/// app's process (iOS starts the app in the background if needed).
struct EndFastIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "End fast"
    static var description = IntentDescription("Ends the fast that is running now.")
    static var openAppWhenRun = false

    @Parameter(title: "Fast id")
    var fastId: String

    init() {}
    init(fastId: String) { self.fastId = fastId }

    func perform() async throws -> some IntentResult {
        await FastActions.end(fastId: fastId)
        return .result()
    }
}

struct StartFastIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Start fast"
    static var description = IntentDescription("Starts a fast now with your usual goal.")
    static var openAppWhenRun = false

    func perform() async throws -> some IntentResult {
        await FastActions.start()
        return .result()
    }
}

/// "+1h": moves the goal of the running fast one hour later.
struct ExtendFastIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Add an hour to the fast"
    static var description = IntentDescription("Moves the goal of the running fast one hour later.")
    static var openAppWhenRun = false

    @Parameter(title: "Fast id")
    var fastId: String

    init() {}
    init(fastId: String) { self.fastId = fastId }

    func perform() async throws -> some IntentResult {
        await FastActions.extend(fastId: fastId)
        return .result()
    }
}

/// "+250 ml" (or +8 oz) of water.
struct AddWaterIntent: AppIntent {
    static var title: LocalizedStringResource = "Add a glass of water"
    static var description = IntentDescription("Logs one glass of water.")
    static var openAppWhenRun = false

    func perform() async throws -> some IntentResult {
        FastActions.addWater()
        return .result()
    }
}

/// The Control Center switch: on starts a fast, off ends it.
struct ToggleFastIntent: SetValueIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Start or end fast"
    static var openAppWhenRun = false

    @Parameter(title: "Fasting")
    var value: Bool

    func perform() async throws -> some IntentResult {
        if value { await FastActions.start() } else { await FastActions.end(fastId: nil) }
        return .result()
    }
}

extension Notification.Name {
    static let pendingActionAdded = Notification.Name("pendingActionAdded")
}
