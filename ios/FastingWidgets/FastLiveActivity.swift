import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// Lock Screen banner: elapsed timer, progress bar towards the goal, and an End fast button.
/// Dynamic Island: compact timer, expanded view with the same bar and button.
struct FastLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: FastActivityAttributes.self) { context in
            LockScreenView(state: context.state, fastId: context.attributes.fastId)
                .activityBackgroundTint(Theme.bg.opacity(0.92))
                .activitySystemActionForegroundColor(Theme.accent2)
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(goalLabel(s.goalHours), systemImage: "timer")
                        .font(Theme.font(14, .semibold))
                        .foregroundStyle(Theme.accent2)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ElapsedText(state: s).font(Theme.font(18, .bold)).monospacedDigit()
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        FastProgressBar(state: s)
                        if s.ended == nil {
                            EndButton(fastId: context.attributes.fastId)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "timer").foregroundStyle(Theme.accent)
            } compactTrailing: {
                ElapsedText(state: s).monospacedDigit().frame(maxWidth: 64).foregroundStyle(Theme.accent2)
            } minimal: {
                ProgressView(timerInterval: s.start...s.goal, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                    .progressViewStyle(.circular)
                    .tint(Theme.accent)
            }
        }
    }
}

private struct LockScreenView: View {
    let state: FastActivityAttributes.ContentState
    let fastId: String

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(Theme.font(13, .semibold)).foregroundStyle(Theme.muted).textCase(.uppercase)
                    ElapsedText(state: state).font(Theme.font(34, .bold)).monospacedDigit().foregroundStyle(Theme.text)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text("\(goalLabel(state.goalHours)) goal").font(Theme.font(13, .semibold)).foregroundStyle(Theme.accent2)
                    Text(state.goal, style: .time).font(Theme.font(13)).foregroundStyle(Theme.muted)
                }
            }
            FastProgressBar(state: state)
            if state.ended == nil {
                EndButton(fastId: fastId)
            }
        }
        .padding(16)
    }

    private var title: String {
        if state.ended != nil { return "Fast ended" }
        return Date() >= state.goal ? "Goal reached 🎉" : "Fasting"
    }
}

/// Counts up from the start; frozen at the end time once the fast is over.
struct ElapsedText: View {
    let state: FastActivityAttributes.ContentState
    var body: some View {
        if let ended = state.ended {
            Text(Duration.seconds(ended.timeIntervalSince(state.start)).formatted(.time(pattern: .hourMinuteSecond)))
        } else {
            Text(timerInterval: state.start...Date.distantFuture, countsDown: false)
        }
    }
}

struct FastProgressBar: View {
    let state: FastActivityAttributes.ContentState
    var body: some View {
        Group {
            if let ended = state.ended {
                ProgressView(value: min(1, ended.timeIntervalSince(state.start) / max(1, state.goal.timeIntervalSince(state.start))))
            } else {
                ProgressView(timerInterval: state.start...state.goal, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
            }
        }
        .progressViewStyle(.linear)
        .tint(Theme.accent)
        .background(Theme.track, in: Capsule())
    }
}

private struct EndButton: View {
    let fastId: String
    var body: some View {
        Button(intent: EndFastIntent(fastId: fastId)) {
            Text("End fast")
                .font(Theme.font(15, .bold))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
        }
        .buttonStyle(.borderedProminent)
        .tint(Theme.accent)
        .foregroundStyle(Theme.onAccent)
    }
}
