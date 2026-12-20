import AppIntents
import SwiftUI
import WidgetKit

// Control Center, Lock Screen and Action button controls (iOS 18 and later).

@available(iOS 18.0, *)
struct FastControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "FastControl", provider: FastControlValue()) { fasting in
            ControlWidgetToggle("Fast", isOn: fasting, action: ToggleFastIntent()) { on in
                Label(on ? "Fasting" : "Start fast", systemImage: on ? "stop.circle.fill" : "play.circle.fill")
            }
            .tint(Theme.accent)
        }
        .displayName("Start or end fast")
        .description("Starts a fast with your usual goal, or ends the one running.")
    }
}

@available(iOS 18.0, *)
struct FastControlValue: ControlValueProvider {
    var previewValue: Bool { false }
    func currentValue() async throws -> Bool { SharedStore.activeFast != nil }
}

@available(iOS 18.0, *)
struct WaterControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "WaterControl") {
            ControlWidgetButton(action: AddWaterIntent()) {
                Label("Add water", systemImage: "drop.fill")
            }
            .tint(Theme.water)
        }
        .displayName("Add a glass of water")
        .description("Logs one glass of water.")
    }
}

@available(iOS 18.0, *)
struct WeightControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "WeightControl") {
            ControlWidgetButton(action: OpenURLIntent(URL(string: "fasting://log/weight")!)) {
                Label("Log weight", systemImage: "scalemass.fill")
            }
            .tint(Theme.accent)
        }
        .displayName("Log weight")
        .description("Opens the app on your weigh-ins.")
    }
}
