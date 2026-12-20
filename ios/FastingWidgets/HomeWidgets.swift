import SwiftUI
import WidgetKit

private func config<V: View>(_ kind: String, _ name: String, _ about: String, _ families: [WidgetFamily], url: String,
                             background: WidgetBackground = WidgetBackground(), @ViewBuilder _ view: @escaping (FastEntry) -> V) -> some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: FastProvider()) { entry in
        view(entry)
            .containerBackground(for: .widget) { background }
            .widgetURL(URL(string: url))
    }
    .configurationDisplayName(name)
    .description(about)
    .supportedFamilies(families)
}

// MARK: Fasting zones (medium)

struct ZonesWidget: Widget {
    var body: some WidgetConfiguration {
        config("ZonesWidget", "Fasting zones", "Your timer moving through the stages of a fast, with End fast and +1h.", [.systemMedium], url: "fasting://fast") {
            ZonesView(entry: $0)
        }
    }
}

struct ZonesView: View {
    let entry: FastEntry

    var body: some View {
        if let f = entry.fast {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 0) {
                        WidgetLabel(icon: "timer", text: "Fasting · \(goalLabel(f.goalHours)) goal")
                        Text(timerInterval: f.start...Date.distantFuture, countsDown: false)
                            .font(Theme.font(32, .bold)).monospacedDigit()
                            .foregroundStyle(Theme.wText)
                            .lineLimit(1).minimumScaleFactor(0.7)
                    }
                    Spacer(minLength: 6)
                    VStack(alignment: .trailing, spacing: 5) {
                        HStack(spacing: 4) {
                            Image(systemName: entry.progress >= 1 ? "checkmark.seal.fill" : "flame.fill").font(.system(size: 10, weight: .bold))
                            Text(entry.progress >= 1 ? "Goal reached" : entry.zone.name).font(Theme.font(11.5, .bold))
                        }
                        .padding(.horizontal, 9).padding(.vertical, 4)
                        .foregroundStyle(Theme.wAccentText)
                        .background(Theme.accent.opacity(0.16), in: Capsule())
                        if let next = FastZone.next(after: entry.hours) {
                            Text("\(next.name) in \(durationLabel(next.from * 3600 - entry.elapsed))")
                                .font(Theme.font(11.5, .semibold)).foregroundStyle(Theme.wMuted).lineLimit(1)
                        }
                    }
                }
                Spacer(minLength: 8)
                ZoneBar(hours: entry.hours, goal: f.goalHours)
                Spacer(minLength: 6)
                HStack {
                    (Text("Goal at ").foregroundStyle(Theme.wMuted) + Text(f.goal, style: .time).foregroundStyle(Theme.wText).bold())
                        .font(Theme.font(11.5, .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                    Spacer(minLength: 6)
                    Button(intent: ExtendFastIntent(fastId: f.id)) {
                        Pill(icon: "plus", text: "1h", fill: Theme.wTrack, fg: Theme.wText)
                    }
                    .buttonStyle(.plain)
                    Button(intent: EndFastIntent(fastId: f.id)) {
                        Pill(icon: "stop.fill", text: "End fast", fill: Theme.accent, fg: Theme.onAccent)
                    }
                    .buttonStyle(.plain)
                }
            }
        } else {
            HStack(spacing: 14) {
                VStack(alignment: .leading, spacing: 4) {
                    WidgetLabel(icon: "fork.knife", text: "Eating window", color: Theme.eat)
                    if let end = entry.lastEnd {
                        Text(timerInterval: end...Date.distantFuture, countsDown: false)
                            .font(Theme.font(30, .bold)).monospacedDigit().foregroundStyle(Theme.wText).lineLimit(1)
                        Text("since your last fast").font(Theme.font(11.5, .semibold)).foregroundStyle(Theme.wMuted)
                    } else {
                        Text("Ready when you are").font(Theme.font(18, .bold)).foregroundStyle(Theme.wText)
                    }
                    Spacer(minLength: 0)
                    Text("Next goal: \(goalLabel(entry.data.fastGoalHours))").font(Theme.font(11.5, .semibold)).foregroundStyle(Theme.wMuted)
                }
                Spacer(minLength: 0)
                Button(intent: StartFastIntent()) {
                    VStack(spacing: 6) {
                        Image(systemName: "play.fill").font(.system(size: 22, weight: .heavy))
                        Text("Start fast").font(Theme.font(13, .bold))
                    }
                    .frame(width: 104, height: 104)
                    .foregroundStyle(Theme.onAccent)
                    .background(Theme.accent, in: RoundedRectangle(cornerRadius: 22))
                }
                .buttonStyle(.plain)
            }
        }
    }
}

// MARK: Water (small, and a Lock Screen ring)

struct WaterWidget: Widget {
    var body: some WidgetConfiguration {
        config("WaterWidget", "Water", "Today's water with a one-tap glass.", [.systemSmall, .accessoryCircular], url: "fasting://log/water") {
            WaterView(entry: $0)
        }
    }
}

struct WaterView: View {
    @Environment(\.widgetFamily) private var family
    let entry: FastEntry

    var body: some View {
        let w = entry.data.water
        let fraction = w.goalMl > 0 ? min(1, entry.waterMl / w.goalMl) : 0
        if family == .accessoryCircular {
            Gauge(value: fraction) {
                Image(systemName: "drop.fill")
            } currentValueLabel: {
                VStack(spacing: 0) {
                    Image(systemName: "drop.fill").font(.system(size: 9))
                    Text("\(Int(fraction * 100))%").font(Theme.font(13, .bold))
                }
            }
            .gaugeStyle(.accessoryCircularCapacity)
            .widgetAccentable()
        } else {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        WidgetLabel(icon: "drop.fill", text: "Water", color: Theme.wMuted)
                        (Text(Fmt.water(entry.waterMl, w.unit)).font(Theme.font(28, .bold)).foregroundStyle(Theme.wText)
                         + Text(" \(Fmt.waterGoal(w.goalMl, w.unit))").font(Theme.font(12, .semibold)).foregroundStyle(Theme.wMuted))
                            .lineLimit(1).minimumScaleFactor(0.7)
                            .padding(.top, 6)
                        let glasses = w.glassMl > 0 ? Int((entry.waterMl / w.glassMl).rounded()) : 0
                        let total = w.glassMl > 0 ? Int((w.goalMl / w.glassMl).rounded()) : 0
                        Text("\(glasses) of \(total) glasses").font(Theme.font(11, .semibold)).foregroundStyle(Theme.wMuted)
                    }
                    Spacer(minLength: 0)
                    Glass(fraction: fraction).frame(width: 26, height: 42)
                }
                Spacer(minLength: 6)
                Button(intent: AddWaterIntent()) {
                    HStack(spacing: 4) {
                        Image(systemName: "plus").font(.system(size: 11, weight: .heavy))
                        Text(Fmt.glass(w.glassMl, w.unit)).font(Theme.font(13, .bold))
                    }
                    .frame(maxWidth: .infinity).frame(height: 34)
                    .foregroundStyle(Theme.onWater)
                    .background(Theme.water, in: Capsule())
                }
                .buttonStyle(.plain)
            }
        }
    }
}

private struct Glass: View {
    var fraction: Double
    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .bottom) {
                UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 10, bottomTrailingRadius: 10, topTrailingRadius: 4)
                    .stroke(Theme.water.opacity(0.45), lineWidth: 2)
                Wave()
                    .fill(Theme.water)
                    .frame(height: max(4, (geo.size.height - 4) * CGFloat(fraction)))
                    .clipShape(UnevenRoundedRectangle(topLeadingRadius: 2, bottomLeadingRadius: 8, bottomTrailingRadius: 8, topTrailingRadius: 2))
                    .padding(2)
            }
        }
    }
}

private struct Wave: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        let a: CGFloat = min(3, r.height / 4)
        p.move(to: CGPoint(x: 0, y: a))
        p.addQuadCurve(to: CGPoint(x: r.width / 2, y: a), control: CGPoint(x: r.width / 4, y: -a))
        p.addQuadCurve(to: CGPoint(x: r.width, y: a), control: CGPoint(x: r.width * 3 / 4, y: a * 3))
        p.addLine(to: CGPoint(x: r.width, y: r.height))
        p.addLine(to: CGPoint(x: 0, y: r.height))
        p.closeSubpath()
        return p
    }
}

// MARK: Today rings (medium)

struct TodayWidget: Widget {
    var body: some WidgetConfiguration {
        config("TodayWidget", "Today", "Fast, water and steps (or calories) as rings.", [.systemMedium], url: "fasting://fast") {
            TodayView(entry: $0)
        }
    }
}

struct TodayView: View {
    let entry: FastEntry

    var body: some View {
        let d = entry.data
        let fastFrac = entry.fast == nil ? 0 : min(1, entry.progress)
        let waterFrac = d.water.goalMl > 0 ? min(1, entry.waterMl / d.water.goalMl) : 0
        let third: (frac: Double, color: Color, icon: String, label: String, value: String, of: String) = {
            if let s = d.steps, let v = entry.steps {
                return (s.goal > 0 ? min(1, v / s.goal) : 0, Theme.steps, "shoeprints.fill", "Steps", Fmt.number(v), "/ \(Fmt.number(s.goal / 1000))k")
            }
            return (d.kcal.goal > 0 ? min(1, entry.kcalEaten / d.kcal.goal) : 0, Theme.food, "fork.knife", "Calories", Fmt.number(entry.kcalEaten), "/ \(Fmt.number(d.kcal.goal))")
        }()
        HStack(spacing: 16) {
            ZStack {
                ring(fastFrac, Theme.accent).frame(width: 116, height: 116)
                ring(waterFrac, Theme.water).frame(width: 86, height: 86)
                ring(third.frac, third.color).frame(width: 56, height: 56)
            }
            VStack(alignment: .leading, spacing: 8) {
                if let f = entry.fast {
                    row("timer", Theme.accent, "Fast", durationLabel(entry.elapsed), "/ \(goalLabel(f.goalHours))")
                } else {
                    row("fork.knife", Theme.eat, "Fast", "Eating", "")
                }
                row("drop.fill", Theme.water, "Water", "\(Fmt.water(entry.waterMl, d.water.unit))\(d.water.unit == "oz" ? " oz" : " L")", Fmt.waterGoal(d.water.goalMl, d.water.unit).replacingOccurrences(of: " L", with: "").replacingOccurrences(of: " oz", with: ""))
                row(third.icon, third.color, third.label, third.value, third.of)
            }
            Spacer(minLength: 0)
        }
        .overlay(alignment: .topTrailing) {
            if d.steps != nil {
                HStack(spacing: 3) {
                    Image(systemName: "fork.knife").font(.system(size: 9, weight: .bold))
                    Text("\(Fmt.number(entry.kcalEaten)) kcal").font(Theme.font(10.5, .bold))
                }
                .foregroundStyle(Theme.food)
            }
        }
    }

    private func ring(_ frac: Double, _ color: Color) -> some View {
        ZStack {
            Circle().stroke(Theme.wTrack, lineWidth: 11)
            Circle().trim(from: 0, to: frac).stroke(color, style: StrokeStyle(lineWidth: 11, lineCap: .round)).rotationEffect(.degrees(-90))
        }
        .padding(5.5)
    }

    private func row(_ icon: String, _ color: Color, _ label: String, _ value: String, _ of: String) -> some View {
        HStack(spacing: 8) {
            Image(systemName: icon).font(.system(size: 11, weight: .bold)).foregroundStyle(color)
                .frame(width: 24, height: 24)
                .background(color.opacity(0.14), in: RoundedRectangle(cornerRadius: 8))
            VStack(alignment: .leading, spacing: 0) {
                (Text(value).font(Theme.font(14, .bold)).foregroundStyle(Theme.wText)
                 + Text(of.isEmpty ? "" : " \(of)").font(Theme.font(11, .semibold)).foregroundStyle(Theme.wMuted))
                    .lineLimit(1).minimumScaleFactor(0.8)
                Text(label.uppercased()).font(Theme.font(9.5, .bold)).kerning(0.6).foregroundStyle(Theme.wMuted)
            }
        }
    }
}

// MARK: Your journey (large)

struct JourneyWidget: Widget {
    var body: some WidgetConfiguration {
        config("JourneyWidget", "Your journey", "Weight trend towards your goal, five weeks of fasts and your streak.", [.systemLarge], url: "fasting://analytics") {
            JourneyView(entry: $0)
        }
    }
}

struct JourneyView: View {
    let entry: FastEntry

    var body: some View {
        let d = entry.data
        VStack(alignment: .leading, spacing: 0) {
            if let w = d.weight {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        WidgetLabel(icon: "scalemass.fill", text: "Your journey")
                        (Text(Fmt.weight(w.latestKg, w.unit)).font(Theme.font(34, .bold)).foregroundStyle(Theme.wText)
                         + Text(" \(w.unit)").font(Theme.font(15, .semibold)).foregroundStyle(Theme.wMuted))
                        let change = w.latestKg - w.firstKg
                        Text("\(change <= 0 ? "▼" : "▲") \(Fmt.weight(abs(change), w.unit)) \(w.unit) since \(Fmt.shortDate(w.firstAt))")
                            .font(Theme.font(12, .bold)).foregroundStyle(change <= 0 ? Theme.ok : Theme.eat)
                    }
                    Spacer()
                    if let goal = w.goalKg {
                        VStack(alignment: .trailing, spacing: 2) {
                            WidgetLabel(icon: "flag.fill", text: "Goal")
                            Text("\(Fmt.weight(goal, w.unit)) \(w.unit)").font(Theme.font(18, .bold)).foregroundStyle(Theme.wText).padding(.top, 4)
                            let left = abs(w.latestKg - goal)
                            Text(left < 0.05 ? "You made it!" : "\(Fmt.weight(left, w.unit)) \(w.unit) to go").font(Theme.font(11.5, .semibold)).foregroundStyle(Theme.wMuted)
                        }
                    }
                }
                WeightChart(points: w.points, goal: w.goalKg, unit: w.unit)
                    .frame(height: 78)
                    .padding(.top, 10)
            } else {
                WidgetLabel(icon: "scalemass.fill", text: "Your journey")
                Text("Log your first weigh-in to see your trend here.")
                    .font(Theme.font(15, .semibold)).foregroundStyle(Theme.wText)
                    .padding(.top, 8)
                Spacer(minLength: 0)
            }
            Rectangle().fill(Theme.wTrack).frame(height: 1).padding(.vertical, 12)
            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 7) {
                    WidgetLabel(icon: "square.grid.3x3.fill", text: "Last 5 weeks")
                    Heatmap(hours: d.heat)
                        .frame(width: 150)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    HStack(spacing: 4) {
                        Image(systemName: "flame.fill").font(.system(size: 24)).foregroundStyle(Theme.eat)
                        Text("\(d.streak.days)").font(Theme.font(34, .bold)).foregroundStyle(Theme.wText)
                    }
                    Text("day streak").font(Theme.font(11.5, .bold)).foregroundStyle(Theme.wMuted)
                    (Text("\(d.streak.fasts30) fasts · ").foregroundStyle(Theme.wText) + Text("\(String(format: "%.1f", d.streak.avgHours))h avg").foregroundStyle(Theme.wAccentText))
                        .font(Theme.font(11.5, .bold)).padding(.top, 4)
                }
            }
        }
    }
}

private struct WeightChart: View {
    var points: [Double]
    var goal: Double?
    var unit: String

    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            let all = points + (goal.map { [$0] } ?? [])
            let lo = (all.min() ?? 0) - 0.5, hi = (all.max() ?? 1) + 0.5
            let y: (Double) -> CGFloat = { v in h - CGFloat((v - lo) / max(0.1, hi - lo)) * h }
            let pts: [CGPoint] = points.enumerated().map { i, v in CGPoint(x: points.count > 1 ? w * CGFloat(i) / CGFloat(points.count - 1) : w, y: y(v)) }
            ZStack(alignment: .topLeading) {
                if let goal {
                    Path { p in p.move(to: CGPoint(x: 0, y: y(goal))); p.addLine(to: CGPoint(x: w, y: y(goal))) }
                        .stroke(Theme.wMuted.opacity(0.6), style: StrokeStyle(lineWidth: 1, dash: [3, 5]))
                    Text("GOAL \(Fmt.weight(goal, unit))").font(Theme.font(9.5, .bold)).foregroundStyle(Theme.wMuted)
                        .position(x: w - 30, y: max(6, y(goal) - 8))
                }
                if pts.count > 1 {
                    Path { p in
                        p.move(to: CGPoint(x: 0, y: h))
                        pts.forEach { p.addLine(to: $0) }
                        p.addLine(to: CGPoint(x: w, y: h))
                        p.closeSubpath()
                    }
                    .fill(LinearGradient(colors: [Theme.accent.opacity(0.35), Theme.accent.opacity(0)], startPoint: .top, endPoint: .bottom))
                    Path { p in p.addLines(pts) }
                        .stroke(Theme.wAccentText, style: StrokeStyle(lineWidth: 2.6, lineCap: .round, lineJoin: .round))
                }
                if let last = pts.last {
                    Circle().fill(Theme.accent.opacity(0.3)).frame(width: 16, height: 16).position(last)
                    Circle().fill(.white).frame(width: 8, height: 8).position(last)
                }
            }
        }
    }
}

private struct Heatmap: View {
    var hours: [Double]

    var body: some View {
        let cells = Array((Array(repeating: -1.0, count: max(0, 35 - hours.count)) + hours).suffix(35))
        let columns = Array(repeating: GridItem(.flexible(), spacing: 4), count: 7)
        LazyVGrid(columns: columns, spacing: 4) {
            ForEach(Array(cells.enumerated()), id: \.offset) { i, h in
                RoundedRectangle(cornerRadius: 4)
                    .fill(color(h))
                    .frame(height: 16)
                    .overlay(i == cells.count - 1 ? RoundedRectangle(cornerRadius: 4).stroke(Theme.wText, lineWidth: 1.5) : nil)
            }
        }
    }

    private func color(_ h: Double) -> Color {
        if h < 0 { return Theme.wTrack.opacity(0.5) }
        if h < 1 { return Theme.wTrack }
        return Theme.accent.opacity(min(1, max(0.25, 0.25 + (h - 12) / 12 * 0.75)))
    }
}

// MARK: Break your fast (small)

struct IdeaWidget: Widget {
    var body: some WidgetConfiguration {
        config("IdeaWidget", "Break your fast", "A meal idea that fits what's left of today's calories.", [.systemSmall], url: "fasting://fast",
               background: WidgetBackground(top: Theme.wIdeaTop, bottom: Theme.wIdeaBottom)) {
            IdeaView(entry: $0)
        }
    }
}

struct IdeaView: View {
    let entry: FastEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            WidgetLabel(icon: "sparkles", text: entry.fast == nil ? "Next meal" : "Break your fast", color: Theme.eat)
            if let idea = entry.data.idea {
                Text(idea.emoji).font(.system(size: 28)).padding(.top, 6)
                Text(idea.name).font(Theme.font(14, .bold)).foregroundStyle(Theme.wText)
                    .lineLimit(3).minimumScaleFactor(0.8).padding(.top, 5)
                Spacer(minLength: 2)
                Text("\(Fmt.number(idea.kcal)) kcal · \(Fmt.number(idea.protein))g protein")
                    .font(Theme.font(11, .semibold)).foregroundStyle(Theme.wMuted).lineLimit(1).minimumScaleFactor(0.8)
                if let f = entry.fast, f.goal > entry.date {
                    (Text("in ") + Text(f.goal, style: .relative)).font(Theme.font(11, .bold)).foregroundStyle(Theme.wAccentText).lineLimit(1)
                }
            } else {
                Spacer()
                Text("Open the app for a meal idea.").font(Theme.font(14, .semibold)).foregroundStyle(Theme.wText)
                Spacer()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: Streak (small)

struct StreakWidget: Widget {
    var body: some WidgetConfiguration {
        config("StreakWidget", "Streak", "Your fasting streak and this week.", [.systemSmall], url: "fasting://analytics") {
            StreakView(entry: $0)
        }
    }
}

struct StreakView: View {
    let entry: FastEntry

    var body: some View {
        let s = entry.data.streak
        let today = (Calendar.current.component(.weekday, from: entry.date) + 5) % 7 // Monday = 0
        VStack(alignment: .leading, spacing: 0) {
            WidgetLabel(icon: "flame.fill", text: "Streak", color: Theme.wMuted)
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text("\(s.days)").font(Theme.font(40, .bold)).foregroundStyle(Theme.wText)
                Text(s.days == 1 ? "day" : "days").font(Theme.font(13, .bold)).foregroundStyle(Theme.wMuted)
            }
            .padding(.top, 4)
            Text(s.best > s.days ? "Best: \(s.best) days" : "Your best yet!").font(Theme.font(11, .semibold)).foregroundStyle(s.best > s.days ? Theme.wMuted : Theme.wAccentText)
            Spacer(minLength: 4)
            HStack(spacing: 0) {
                ForEach(0..<7, id: \.self) { i in
                    VStack(spacing: 4) {
                        dot(s.week.indices.contains(i) ? s.week[i] : nil, isToday: i == today)
                        Text(["M", "T", "W", "T", "F", "S", "S"][i]).font(Theme.font(9, .bold)).foregroundStyle(Theme.wMuted)
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
    }

    @ViewBuilder private func dot(_ v: Double?, isToday: Bool) -> some View {
        ZStack {
            Circle().fill(Theme.wTrack)
            if let v, v >= 1 {
                Circle().fill(Theme.accent)
            } else if let v, v > 0 {
                Circle().trim(from: 0, to: v).stroke(Theme.accent, lineWidth: 7.5).rotationEffect(.degrees(-90)).padding(3.75)
            }
            if isToday { Circle().stroke(Theme.wText, lineWidth: 1.5).padding(-2) }
        }
        .frame(width: 15, height: 15)
    }
}
