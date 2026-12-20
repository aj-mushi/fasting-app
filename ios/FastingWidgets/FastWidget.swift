import SwiftUI
import WidgetKit

/// Fast ring (small Home Screen widget, also great in StandBy) and the Lock Screen fast widgets:
/// a ring with hours, a zone bar, and the timer above the clock.
struct FastWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FastWidget", provider: FastProvider()) { entry in
            FastWidgetView(entry: entry)
                .containerBackground(for: .widget) { WidgetBackground() }
                .widgetURL(URL(string: "fasting://fast"))
        }
        .configurationDisplayName("Fast ring")
        .description("Your fasting timer, progress and fasting stage.")
        .supportedFamilies([.systemSmall, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

struct FastWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: FastEntry

    var body: some View {
        switch family {
        case .accessoryCircular: LockFastCircle(entry: entry)
        case .accessoryRectangular: LockZoneBar(entry: entry)
        case .accessoryInline: inline
        default: FastRingSmall(entry: entry)
        }
    }

    @ViewBuilder private var inline: some View {
        if let f = entry.fast {
            Text("\(Image(systemName: "flame.fill")) ") + Text(timerInterval: f.start...Date.distantFuture, countsDown: false) + Text(" · \(entry.zone.name)")
        } else if let end = entry.lastEnd {
            Text("\(Image(systemName: "fork.knife")) Eating · ") + Text(end, style: .relative)
        } else {
            Text("\(Image(systemName: "timer")) No fast running")
        }
    }
}

struct FastRingSmall: View {
    let entry: FastEntry

    var body: some View {
        ZStack {
            FastRing(progress: entry.fast == nil ? 0 : entry.progress, lineWidth: 11)
                .padding(-4)
            VStack(spacing: 1) {
                if let f = entry.fast {
                    HStack(spacing: 3) {
                        Image(systemName: entry.progress >= 1 ? "checkmark.seal.fill" : "flame.fill").font(.system(size: 9, weight: .heavy))
                        Text(entry.progress >= 1 ? "GOAL" : entry.zone.short).font(Theme.font(9, .heavy)).kerning(0.5)
                    }
                    .foregroundStyle(Theme.wAccentText)
                    .lineLimit(1)
                    Text(timerInterval: f.start...Date.distantFuture, countsDown: false)
                        .font(Theme.font(21, .bold)).monospacedDigit()
                        .foregroundStyle(Theme.wText)
                        .multilineTextAlignment(.center)
                        .minimumScaleFactor(0.6)
                        .lineLimit(1)
                        .frame(maxWidth: 96)
                    Text("of \(goalLabel(f.goalHours)) · \(Int(entry.progress * 100))%")
                        .font(Theme.font(10.5, .semibold)).foregroundStyle(Theme.wMuted)
                } else {
                    Image(systemName: "fork.knife").font(.system(size: 14, weight: .bold)).foregroundStyle(Theme.eat)
                    Text("EATING").font(Theme.font(9, .heavy)).kerning(0.5).foregroundStyle(Theme.wMuted)
                    if let end = entry.lastEnd {
                        Text(timerInterval: end...Date.distantFuture, countsDown: false)
                            .font(Theme.font(19, .bold)).monospacedDigit().foregroundStyle(Theme.wText)
                            .multilineTextAlignment(.center).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: 96)
                    }
                    Button(intent: StartFastIntent()) {
                        HStack(spacing: 3) {
                            Image(systemName: "play.fill").font(.system(size: 8, weight: .heavy))
                            Text("Start").font(Theme.font(11, .bold))
                        }
                        .padding(.horizontal, 10).frame(height: 22)
                        .foregroundStyle(Theme.onAccent)
                        .background(Theme.accent, in: Capsule())
                    }
                    .buttonStyle(.plain)
                    .padding(.top, 2)
                }
            }
        }
    }
}

// MARK: Lock Screen (iOS tints these to match the clock)

struct LockFastCircle: View {
    let entry: FastEntry
    var body: some View {
        Gauge(value: min(1, entry.progress)) {
            Image(systemName: "flame.fill")
        } currentValueLabel: {
            if entry.fast != nil {
                VStack(spacing: 0) {
                    Image(systemName: "flame.fill").font(.system(size: 9))
                    Text("\(Int(entry.hours))h").font(Theme.font(15, .bold))
                }
            } else {
                Image(systemName: "fork.knife")
            }
        }
        .gaugeStyle(.accessoryCircularCapacity)
        .widgetAccentable()
    }
}

struct LockZoneBar: View {
    let entry: FastEntry
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let f = entry.fast {
                HStack(spacing: 4) {
                    Image(systemName: entry.progress >= 1 ? "checkmark.seal.fill" : "flame.fill")
                    Text(entry.progress >= 1 ? "Goal reached" : entry.zone.name)
                }
                .font(Theme.font(13, .bold))
                if let next = FastZone.next(after: entry.hours) {
                    Text("\(next.name) in \(durationLabel(next.from * 3600 - entry.elapsed))").font(Theme.font(12, .semibold)).opacity(0.8)
                } else {
                    Text(timerInterval: f.start...Date.distantFuture, countsDown: false).font(Theme.font(12, .semibold)).opacity(0.8)
                }
                let scale = FastZone.scale(hours: entry.hours, goal: f.goalHours)
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        Capsule().fill(.white.opacity(0.25))
                        Capsule().fill(.white).frame(width: geo.size.width * CGFloat(min(1, entry.hours / scale))).widgetAccentable()
                        Capsule().fill(.white).frame(width: 2, height: 12).offset(x: geo.size.width * CGFloat(min(1, f.goalHours / scale)) - 1)
                    }
                }
                .frame(height: 6)
                .padding(.top, 4)
            } else if let end = entry.lastEnd {
                Text("Eating window").font(Theme.font(13, .bold))
                Text(timerInterval: end...Date.distantFuture, countsDown: false).font(Theme.font(20, .bold)).monospacedDigit()
            } else {
                Text("No fast running").font(Theme.font(14, .semibold))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
