import SwiftUI
import WidgetKit

// MARK: Timeline shared by all Home and Lock Screen widgets

struct FastEntry: TimelineEntry {
    let date: Date
    let fast: SharedStore.ActiveFast?
    let lastEnd: Date?
    let data: WidgetData

    var elapsed: Double { fast.map { max(0, date.timeIntervalSince($0.start)) } ?? 0 }
    var hours: Double { elapsed / 3600 }
    /// 0...1 towards the goal (more than 1 past it).
    var progress: Double {
        guard let f = fast, f.goalHours > 0 else { return 0 }
        return elapsed / (f.goalHours * 3600)
    }
    var zone: FastZone { FastZone.at(hours: hours) }

    var waterMl: Double { data.isToday(date) ? data.water.ml : 0 }
    var kcalEaten: Double { data.isToday(date) ? data.kcal.eaten : 0 }
    var steps: Double? { data.steps.map { data.isToday(date) ? $0.value : 0 } }

    static let sample = FastEntry(
        date: .now,
        fast: .init(id: "sample", start: .now.addingTimeInterval(-(14 * 3600 + 32 * 60)), goalHours: 18),
        lastEnd: nil, data: .sample)
}

struct FastProvider: TimelineProvider {
    func placeholder(in context: Context) -> FastEntry { .sample }

    func getSnapshot(in context: Context, completion: @escaping (FastEntry) -> Void) {
        let now = current(at: .now)
        // The widget gallery shows sample numbers until the app has sent real ones.
        completion(context.isPreview && now.data.updatedAt == 0 ? .sample : now)
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<FastEntry>) -> Void) {
        // Text timers count by themselves; an entry every 5 minutes moves rings, bars and zones.
        let now = Date()
        var entries = (0..<48).map { current(at: now.addingTimeInterval(Double($0) * 300)) }
        // Start fresh at midnight so today's water and calories go back to zero.
        let midnight = Calendar.current.startOfDay(for: now).addingTimeInterval(86400)
        entries = entries.filter { $0.date < midnight }
        if midnight < now.addingTimeInterval(48 * 300) { entries.append(current(at: midnight)) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    private func current(at date: Date) -> FastEntry {
        FastEntry(date: date, fast: SharedStore.activeFast, lastEnd: SharedStore.lastEnd, data: SharedStore.widgetData ?? .empty)
    }
}

// MARK: Pieces

/// The glowing fast ring: teal gradient towards the goal, then indigo laps past it.
struct FastRing: View {
    var progress: Double
    var lineWidth: CGFloat
    var track: Color = Theme.wTrack
    var showCap = true

    var body: some View {
        let lap = progress > 1 ? (progress - 1).truncatingRemainder(dividingBy: 1) : 0
        let shown = progress > 1 ? (lap == 0 ? 1 : lap) : max(0, progress)
        ZStack {
            Circle().stroke(track, lineWidth: lineWidth)
            if progress > 1 {
                Circle().stroke(LinearGradient(colors: [Theme.accentDeep, Theme.accent2], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: lineWidth)
            }
            Circle()
                .trim(from: 0, to: shown)
                .stroke(progress > 1
                        ? AnyShapeStyle(Theme.lap)
                        : AnyShapeStyle(AngularGradient(colors: [Theme.accentDeep, Theme.accent2], center: .center, startAngle: .degrees(0), endAngle: .degrees(360 * max(shown, 0.01)))),
                        style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
            if showCap && shown > 0.02 {
                // A bright dot at the end of the arc: drawn at the top, then turned with the arc.
                GeometryReader { geo in
                    Circle().fill(.white)
                        .frame(width: lineWidth * 0.42, height: lineWidth * 0.42)
                        .shadow(color: progress > 1 ? Theme.lap : Theme.accent2, radius: lineWidth * 0.5)
                        .position(x: geo.size.width / 2, y: 0)
                }
                .rotationEffect(.degrees(360 * shown))
            }
        }
        .padding(lineWidth / 2)
    }
}

/// Fed · Settling · Fat burning · Ketosis (· Autophagy) with a marker at `hours` and a tick at the goal.
struct ZoneBar: View {
    var hours: Double
    var goal: Double
    var height: CGFloat = 8
    var showLabels = true
    var off: Color = Theme.wTrack
    var labelColor: Color = Theme.wMuted
    var activeLabel: Color = Theme.wAccentText
    var tick: Color = Theme.wText

    var body: some View {
        let scale = FastZone.scale(hours: hours, goal: goal)
        let zones = FastZone.shown(scale: scale)
        let current = FastZone.at(hours: hours)
        VStack(alignment: .leading, spacing: 6) {
            GeometryReader { geo in
                let w = geo.size.width
                ZStack(alignment: .leading) {
                    ForEach(zones, id: \.name) { z in
                        let a: CGFloat = CGFloat(z.from / scale) * w
                        let b: CGFloat = CGFloat(min(z.to, scale) / scale) * w
                        let fill: CGFloat = CGFloat(max(0, min(1, (hours - z.from) / (min(z.to, scale) - z.from))))
                        ZStack(alignment: .leading) {
                            Capsule().fill(off)
                            Capsule().fill(color(z)).frame(width: max(0, (b - a - 3) * fill))
                        }
                        .frame(width: max(0, b - a - 3), height: height)
                        .clipShape(Capsule())
                        .offset(x: a)
                    }
                    Capsule().fill(tick.opacity(0.6))
                        .frame(width: 2, height: height + 10)
                        .offset(x: CGFloat(min(goal, scale) / scale) * w - 1)
                    Circle().fill(.white)
                        .frame(width: height * 2, height: height * 2)
                        .shadow(color: Theme.accent2, radius: 5)
                        .overlay(Circle().stroke(Theme.accent.opacity(0.35), lineWidth: 3))
                        .offset(x: CGFloat(min(hours, scale) / scale) * w - height)
                }
                .frame(height: height * 2)
            }
            .frame(height: height * 2)
            if showLabels {
                GeometryReader { geo in
                    ZStack(alignment: .leading) {
                        ForEach(zones, id: \.name) { z in
                            Text(z.short)
                                .font(Theme.font(9, .bold))
                                .foregroundStyle(z == current ? activeLabel : labelColor)
                                .lineLimit(1)
                                .fixedSize()
                                .offset(x: CGFloat(z.from / scale) * geo.size.width)
                        }
                    }
                }
                .frame(height: 12)
            }
        }
    }

    private func color(_ z: FastZone) -> Color {
        switch z.name {
        case "Fed": return Color(hex: 0x5a7471)
        case "Settling": return Color(hex: 0x2fa59a)
        case "Fat burning": return Theme.accent
        case "Ketosis": return Theme.lap
        default: return Color(hex: 0xc084fc)
        }
    }
}

/// Small uppercase heading with an icon: "💧 WATER".
struct WidgetLabel: View {
    var icon: String
    var text: String
    var color: Color = Theme.wMuted

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: icon).font(.system(size: 10, weight: .bold))
            Text(text.uppercased()).font(Theme.font(10.5, .bold)).kerning(1)
        }
        .foregroundStyle(color)
        .lineLimit(1)
    }
}

struct Pill: View {
    var icon: String
    var text: String
    var fill: Color
    var fg: Color

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: icon).font(.system(size: 10, weight: .heavy))
            Text(text).font(Theme.font(12.5, .bold))
        }
        .padding(.horizontal, 12)
        .frame(height: 30)
        .foregroundStyle(fg)
        .background(fill, in: Capsule())
    }
}

/// The background every Home Screen widget shares.
struct WidgetBackground: View {
    var top: Color = Theme.wTop
    var bottom: Color = Theme.wBottom
    var body: some View {
        LinearGradient(colors: [top, bottom], startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}

// MARK: Formatting

enum Fmt {
    static func water(_ ml: Double, _ unit: String) -> String {
        unit == "oz" ? "\(Int((ml / 29.5735).rounded()))" : String(format: "%.2f", ml / 1000).replacingOccurrences(of: #"\.?0+$"#, with: "", options: .regularExpression)
    }
    static func waterGoal(_ ml: Double, _ unit: String) -> String {
        unit == "oz" ? "/ \(Int((ml / 29.5735).rounded())) oz" : "/ \(String(format: "%g", (ml / 100).rounded() / 10)) L"
    }
    static func glass(_ ml: Double, _ unit: String) -> String {
        unit == "oz" ? "\(Int((ml / 29.5735).rounded())) oz" : "\(Int(ml)) ml"
    }
    static func weight(_ kg: Double, _ unit: String) -> String {
        String(format: "%.1f", unit == "lb" ? kg / 0.45359237 : kg)
    }
    static func number(_ x: Double) -> String {
        let f = NumberFormatter()
        f.numberStyle = .decimal
        f.maximumFractionDigits = 0
        return f.string(from: NSNumber(value: x)) ?? "\(Int(x))"
    }
    static func shortDate(_ ms: Double) -> String {
        let f = DateFormatter()
        f.setLocalizedDateFormatFromTemplate("MMM d")
        return f.string(from: Date(timeIntervalSince1970: ms / 1000))
    }
}
