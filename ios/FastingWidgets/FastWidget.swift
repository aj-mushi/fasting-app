import SwiftUI
import WidgetKit

/// Lock Screen widget (circular and rectangular) plus a small Home Screen widget.
/// Shows the running fast's elapsed time and progress, or time since the last fast.
struct FastEntry: TimelineEntry {
    let date: Date
    let fast: SharedStore.ActiveFast?
    let lastEnd: Date?
}

struct FastProvider: TimelineProvider {
    func placeholder(in context: Context) -> FastEntry {
        FastEntry(date: .now, fast: .init(id: "x", start: .now.addingTimeInterval(-10 * 3600), goalHours: 16), lastEnd: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (FastEntry) -> Void) {
        completion(context.isPreview ? placeholder(in: context) : current(at: .now))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FastEntry>) -> Void) {
        // Text timers update by themselves; extra entries every 15 minutes move the gauges.
        let now = Date()
        let entries = (0..<16).map { current(at: now.addingTimeInterval(Double($0) * 15 * 60)) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    private func current(at date: Date) -> FastEntry {
        FastEntry(date: date, fast: SharedStore.activeFast, lastEnd: SharedStore.lastEnd)
    }
}

struct FastWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FastWidget", provider: FastProvider()) { entry in
            FastWidgetView(entry: entry)
                .containerBackground(Theme.bg, for: .widget)
                .widgetURL(URL(string: "fasting://fast"))
        }
        .configurationDisplayName("Fast timer")
        .description("Your fasting timer and progress.")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .systemSmall])
    }
}

struct FastWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: FastEntry

    private var progress: Double {
        guard let f = entry.fast else { return 0 }
        return min(1, max(0, entry.date.timeIntervalSince(f.start) / (f.goalHours * 3600)))
    }

    var body: some View {
        switch family {
        case .accessoryCircular: circular
        case .accessoryRectangular: rectangular
        case .accessoryInline: inline
        default: small
        }
    }

    private var circular: some View {
        Gauge(value: progress) {
            Image(systemName: "timer")
        } currentValueLabel: {
            if let f = entry.fast {
                Text("\(Int(entry.date.timeIntervalSince(f.start) / 3600))h")
            } else {
                Image(systemName: "fork.knife")
            }
        }
        .gaugeStyle(.accessoryCircularCapacity)
        .widgetAccentable()
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            if let f = entry.fast {
                Text(entry.date >= f.goal ? "Goal reached" : "Fasting · \(goalLabel(f.goalHours))").font(Theme.font(13, .semibold))
                Text(timerInterval: f.start...Date.distantFuture, countsDown: false).font(Theme.font(20, .bold)).monospacedDigit()
                ProgressView(timerInterval: f.start...f.goal, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                    .widgetAccentable()
            } else if let end = entry.lastEnd {
                Text("Eating window").font(Theme.font(13, .semibold))
                Text(timerInterval: end...Date.distantFuture, countsDown: false).font(Theme.font(20, .bold)).monospacedDigit()
            } else {
                Text("No fast running").font(Theme.font(14, .semibold))
            }
        }
    }

    @ViewBuilder private var inline: some View {
        if let f = entry.fast {
            Text(timerInterval: f.start...Date.distantFuture, countsDown: false)
        } else {
            Text("No fast running")
        }
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(entry.fast == nil ? "EATING" : "FASTING")
                .font(Theme.font(12, .semibold)).foregroundStyle(Theme.muted)
            if let f = entry.fast {
                Text(timerInterval: f.start...Date.distantFuture, countsDown: false)
                    .font(Theme.font(24, .bold)).monospacedDigit().foregroundStyle(Theme.text)
                ProgressView(timerInterval: f.start...f.goal, countsDown: false) { EmptyView() } currentValueLabel: { EmptyView() }
                    .tint(Theme.accent)
                Text("\(goalLabel(f.goalHours)) goal").font(Theme.font(12)).foregroundStyle(Theme.accent2)
            } else if let end = entry.lastEnd {
                Text(timerInterval: end...Date.distantFuture, countsDown: false)
                    .font(Theme.font(24, .bold)).monospacedDigit().foregroundStyle(Theme.text)
                Text("since your last fast").font(Theme.font(12)).foregroundStyle(Theme.muted)
            } else {
                Text("Tap to start").font(Theme.font(16, .semibold)).foregroundStyle(Theme.accent2)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
