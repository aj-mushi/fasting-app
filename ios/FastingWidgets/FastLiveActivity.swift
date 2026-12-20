import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

/// Lock Screen banner: ring, timer, zone bar towards the goal, and +1h, +water and End fast.
/// Dynamic Island: a ring and the timer; long press for the zone bar and buttons.
/// The timer, ring and bar count by themselves from `start`, so the app never has to wake up.
struct FastLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: FastActivityAttributes.self) { context in
            LockScreenView(state: context.state, fastId: context.attributes.fastId)
                .activityBackgroundTint(Theme.bg.opacity(0.88))
                .activitySystemActionForegroundColor(Theme.accent2)
        } dynamicIsland: { context in
            let s = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 10) {
                        LiveRing(state: s).frame(width: 44, height: 44)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(s.ended == nil ? "FASTING" : "FAST ENDED").font(Theme.font(11, .bold)).kerning(0.7).foregroundStyle(Theme.accent2)
                            Text("\(goalLabel(s.goalHours)) goal").font(Theme.font(12, .semibold)).foregroundStyle(Theme.muted)
                        }
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ElapsedText(state: s).font(Theme.font(26, .bold)).monospacedDigit().foregroundStyle(Theme.text)
                        .multilineTextAlignment(.trailing).frame(maxWidth: 140, alignment: .trailing)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 12) {
                        LiveZoneBar(state: s)
                        if s.ended == nil {
                            HStack(spacing: 8) {
                                LiveButton(intent: ExtendFastIntent(fastId: context.attributes.fastId), icon: "plus", text: "1h", prominent: false).frame(width: 80)
                                LiveButton(intent: EndFastIntent(fastId: context.attributes.fastId), icon: "stop.fill", text: "End fast", prominent: true)
                            }
                        }
                    }
                    .padding(.top, 8)
                }
            } compactLeading: {
                LiveRing(state: s, lineWidth: 4).frame(width: 22, height: 22)
            } compactTrailing: {
                ElapsedText(state: s).font(Theme.font(14, .bold)).monospacedDigit().frame(maxWidth: 64).foregroundStyle(Theme.accent2)
            } minimal: {
                LiveRing(state: s, lineWidth: 4).frame(width: 22, height: 22)
            }
        }
    }
}

private struct LockScreenView: View {
    let state: FastActivityAttributes.ContentState
    let fastId: String

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 13) {
                LiveRing(state: state, lineWidth: 7).frame(width: 60, height: 60)
                    .overlay {
                        Image(systemName: state.ended != nil || Date() >= state.goal ? "checkmark" : "flame.fill")
                            .font(.system(size: 18, weight: .bold)).foregroundStyle(Theme.accent2)
                    }
                VStack(alignment: .leading, spacing: 0) {
                    HStack {
                        Text(title).font(Theme.font(11.5, .bold)).kerning(0.7).foregroundStyle(Theme.accent2).textCase(.uppercase)
                        Spacer()
                        (Text("\(goalLabel(state.goalHours)) · ends ") + Text(state.goal, style: .time))
                            .font(Theme.font(11.5, .semibold)).foregroundStyle(Theme.muted)
                    }
                    ElapsedText(state: state).font(Theme.font(32, .bold)).monospacedDigit().foregroundStyle(Theme.text)
                }
            }
            LiveZoneBar(state: state)
            if state.ended == nil {
                HStack(spacing: 8) {
                    LiveButton(intent: ExtendFastIntent(fastId: fastId), icon: "plus", text: "1h", prominent: false).frame(width: 74)
                    LiveButton(intent: AddWaterIntent(), icon: "drop.fill", text: "Water", prominent: false, iconColor: Theme.water).frame(width: 96)
                    LiveButton(intent: EndFastIntent(fastId: fastId), icon: "stop.fill", text: "End fast", prominent: true)
                }
            }
        }
        .padding(16)
    }

    private var title: String {
        if state.ended != nil { return "Fast ended" }
        return Date() >= state.goal ? "Goal reached 🎉" : "Fasting"
    }
}

/// A ring that fills by itself towards the goal.
private struct LiveRing: View {
    let state: FastActivityAttributes.ContentState
    var lineWidth: CGFloat = 6

    var body: some View {
        Group {
            if let ended = state.ended {
                ProgressView(value: min(1, ended.timeIntervalSince(state.start) / max(1, state.goal.timeIntervalSince(state.start))))
            } else {
                ProgressView(timerInterval: state.start...state.goal, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
            }
        }
        .progressViewStyle(.circular)
        .tint(Theme.accent)
    }
}

/// The zone bar: fills by itself across a day, with gaps where the stages change and a tick at the goal.
private struct LiveZoneBar: View {
    let state: FastActivityAttributes.ContentState

    var body: some View {
        let goalHours = state.goal.timeIntervalSince(state.start) / 3600
        let scale = FastZone.scale(hours: 0, goal: goalHours)
        let zones = FastZone.shown(scale: scale)
        VStack(alignment: .leading, spacing: 5) {
            GeometryReader { geo in
                let w = geo.size.width
                ZStack(alignment: .leading) {
                    Group {
                        if let ended = state.ended {
                            ProgressView(value: min(1, ended.timeIntervalSince(state.start) / (scale * 3600)))
                        } else {
                            ProgressView(timerInterval: state.start...state.start.addingTimeInterval(scale * 3600), countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                        }
                    }
                    .progressViewStyle(.linear)
                    .tint(Theme.accent)
                    .background(Theme.track, in: Capsule())
                    ForEach(zones.dropFirst(), id: \.name) { z in
                        Rectangle().fill(Theme.bg).frame(width: 3, height: 10).offset(x: CGFloat(z.from / scale) * w - 1.5)
                    }
                    Capsule().fill(.white.opacity(0.8)).frame(width: 2, height: 14).offset(x: CGFloat(min(goalHours, scale) / scale) * w - 1)
                }
                .frame(height: 14)
            }
            .frame(height: 14)
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    ForEach(zones, id: \.name) { z in
                        Text(z.short).font(Theme.font(9, .bold)).foregroundStyle(Theme.muted).fixedSize()
                            .offset(x: CGFloat(z.from / scale) * geo.size.width)
                    }
                }
            }
            .frame(height: 11)
        }
    }
}

private struct LiveButton<I: AppIntent>: View {
    let intent: I
    let icon: String
    let text: String
    let prominent: Bool
    var iconColor: Color? = nil

    var body: some View {
        Button(intent: intent) {
            HStack(spacing: 5) {
                Image(systemName: icon).font(.system(size: 11, weight: .heavy)).foregroundStyle(iconColor ?? (prominent ? Theme.onAccent : Theme.text))
                Text(text).font(Theme.font(14, .bold))
            }
            .frame(maxWidth: .infinity)
            .frame(height: 36)
            .foregroundStyle(prominent ? Theme.onAccent : Theme.text)
            .background(prominent ? Theme.accent : Color.white.opacity(0.1), in: Capsule())
        }
        .buttonStyle(.plain)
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
