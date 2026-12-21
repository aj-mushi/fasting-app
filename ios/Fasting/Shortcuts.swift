import AppIntents
import Foundation

// Siri and the Shortcuts app: "Hey Siri, start a fast in Funga", "How long have I been fasting
// in Funga", and so on. They reuse the same actions as the widgets (Shared/FastIntents.swift),
// so the web app records them through the pending-actions list (public/js/native.js, apply()).

/// Ends whatever fast is running (the widget version needs the fast's id).
struct EndCurrentFastIntent: AppIntent {
    static var title: LocalizedStringResource = "End my fast"
    static var description = IntentDescription("Ends the fast that is running now.")
    static var openAppWhenRun = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let fast = SharedStore.activeFast else { return .result(dialog: "You're not fasting right now.") }
        let elapsed = Date.now.timeIntervalSince(fast.start)
        await FastActions.end(fastId: fast.id)
        return .result(dialog: "Fast ended after \(durationLabel(elapsed)). Nice work.")
    }
}

/// "How long have I been fasting?"
struct FastStatusIntent: AppIntent {
    static var title: LocalizedStringResource = "How long have I been fasting"
    static var description = IntentDescription("Tells you how long your fast has run and how long is left.")
    static var openAppWhenRun = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let fast = SharedStore.activeFast else {
            if let end = SharedStore.lastEnd {
                return .result(dialog: "You're not fasting. Your last fast ended \(durationLabel(Date.now.timeIntervalSince(end))) ago.")
            }
            return .result(dialog: "You're not fasting right now.")
        }
        let elapsed = Date.now.timeIntervalSince(fast.start)
        let left = fast.goal.timeIntervalSince(.now)
        let zone = FastZone.at(hours: elapsed / 3600).name.lowercased()
        let goal = Int(fast.goalHours)
        if left > 0 {
            return .result(dialog: "You've been fasting for \(durationLabel(elapsed)), \(zone) stage. \(durationLabel(left)) to go to your \(goal) hour goal.")
        }
        return .result(dialog: "You've been fasting for \(durationLabel(elapsed)). You passed your \(goal) hour goal \(durationLabel(-left)) ago.")
    }
}

/// "Log my weight": asks for the number, in the unit you use in the app.
struct LogWeightIntent: AppIntent {
    static var title: LocalizedStringResource = "Log my weight"
    static var description = IntentDescription("Logs a weigh-in in the unit you use in Funga.")
    static var openAppWhenRun = false

    @Parameter(title: "Weight", requestValueDialog: "What do you weigh?")
    var weight: Double

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let unit = SharedStore.widgetData?.weight?.unit ?? "kg"
        let kg = unit == "lb" ? weight * 0.45359237 : weight
        guard kg > 20, kg < 400 else { return .result(dialog: "That doesn't look like a weight. Try again?") }
        FastActions.logWeight(kg: kg)
        let shown = weight.formatted(.number.precision(.fractionLength(0...1)))
        return .result(dialog: "Logged \(shown) \(unit).")
    }
}

/// The phrases Siri listens for, and the Funga actions listed in the Shortcuts app.
struct FungaShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: StartFastIntent(), phrases: [
            "Start a fast in \(.applicationName)",
            "Start my fast with \(.applicationName)",
            "\(.applicationName) start fasting",
        ], shortTitle: "Start fast", systemImageName: "play.circle")
        AppShortcut(intent: EndCurrentFastIntent(), phrases: [
            "End my fast in \(.applicationName)",
            "Stop my fast with \(.applicationName)",
            "\(.applicationName) end fast",
        ], shortTitle: "End fast", systemImageName: "stop.circle")
        AppShortcut(intent: FastStatusIntent(), phrases: [
            "How long have I been fasting in \(.applicationName)",
            "How is my fast going in \(.applicationName)",
            "\(.applicationName) fast status",
        ], shortTitle: "Fast status", systemImageName: "timer")
        AppShortcut(intent: AddWaterIntent(), phrases: [
            "Log water in \(.applicationName)",
            "Add a glass of water to \(.applicationName)",
        ], shortTitle: "Add water", systemImageName: "drop")
        AppShortcut(intent: LogWeightIntent(), phrases: [
            "Log my weight in \(.applicationName)",
            "Add a weigh-in to \(.applicationName)",
        ], shortTitle: "Log weight", systemImageName: "scalemass")
    }
}
