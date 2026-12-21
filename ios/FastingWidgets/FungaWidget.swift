import SwiftUI
import WidgetKit

/// The Funga mark on the Lock Screen: the candle F inside the flame ring, where the ring fills up
/// as the fast moves towards its goal. Lock Screen widgets are tinted by iOS to match the clock,
/// so the mark is drawn from shapes (not a picture) and only the ring and flame are accentable.
struct FungaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FungaWidget", provider: FastProvider()) { entry in
            FungaWidgetView(entry: entry)
                .containerBackground(for: .widget) { Color.clear }
                .widgetURL(URL(string: "fasting://fast"))
        }
        .configurationDisplayName("Funga")
        .description("The Funga logo on your Lock Screen. Its ring fills as your fast reaches its goal.")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular])
    }
}

struct FungaWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: FastEntry

    var body: some View {
        switch family {
        case .accessoryRectangular: rectangular
        default: circular
        }
    }

    private var circular: some View {
        ZStack {
            AccessoryWidgetBackground()
            FungaMark(progress: entry.fast == nil ? nil : entry.progress, lit: entry.fast != nil)
                .padding(5)
        }
    }

    private var rectangular: some View {
        HStack(spacing: 8) {
            FungaMark(progress: entry.fast == nil ? nil : entry.progress, lit: entry.fast != nil)
                .frame(width: 46, height: 46)
            VStack(alignment: .leading, spacing: 1) {
                if let f = entry.fast {
                    Text(entry.progress >= 1 ? "Goal reached" : entry.zone.name)
                        .font(Theme.font(13, .bold)).lineLimit(1)
                    Text(timerInterval: f.start...Date.distantFuture, countsDown: false)
                        .font(Theme.font(18, .bold)).monospacedDigit().lineLimit(1)
                    Text("\(Int(min(entry.progress, 9.99) * 100))% of \(goalLabel(f.goalHours))")
                        .font(Theme.font(11, .semibold)).opacity(0.75).lineLimit(1)
                } else {
                    Text("Funga").font(Theme.font(13, .bold))
                    if let end = entry.lastEnd {
                        Text(timerInterval: end...Date.distantFuture, countsDown: false)
                            .font(Theme.font(18, .bold)).monospacedDigit().lineLimit(1)
                        Text("Eating window").font(Theme.font(11, .semibold)).opacity(0.75)
                    } else {
                        Text("No fast running").font(Theme.font(12, .semibold)).opacity(0.75)
                    }
                }
            }
            Spacer(minLength: 0)
        }
    }
}

/// The candle F in the flame ring, drawn in the same 1024 grid as docs/brand/icon.svg.
/// `progress` nil draws the whole ring faintly (no fast running); otherwise the ring fills from
/// the right of the flame, clockwise, and the faint track shows what is left.
struct FungaMark: View {
    var progress: Double?
    var lit: Bool = true

    // The ring as drawn in the icon: centre (512, 540), radius 330, a gap of 46.4° where the flame sits.
    private static let ringShare = 0.8722
    private static let ringStart = -79.6

    var body: some View {
        GeometryReader { geo in
            let side = min(geo.size.width, geo.size.height)
            let s = side / Grid.size
            ZStack(alignment: .topLeading) {
                ring(s: s, progress: 1).opacity(progress == nil ? 0.45 : 0.25)
                if let p = progress {
                    ring(s: s, progress: min(1, max(0.02, p))).widgetAccentable()
                }
                FungaCandleF().fill(.primary)
                FungaFlame(inner: false).fill(.primary).opacity(lit ? 1 : 0.35).widgetAccentable()
                if lit { FungaFlame(inner: true).fill(Color.black.opacity(0.45)) }
            }
            .frame(width: side, height: side)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private func ring(s: CGFloat, progress: Double) -> some View {
        Circle()
            .trim(from: 0, to: Self.ringShare * progress)
            .stroke(.primary, style: StrokeStyle(lineWidth: 46 * s, lineCap: .round))
            .rotationEffect(.degrees(Self.ringStart))
            .frame(width: 660 * s, height: 660 * s)
            .offset(x: (512 - 330 - Grid.x) * s, y: (540 - 330 - Grid.y) * s)
    }
}

/// The square of the icon's 1024 grid that holds the ring and the flame's tip.
private enum Grid {
    static let x: CGFloat = 101
    static let y: CGFloat = 66
    static let size: CGFloat = 832
}

private extension Path {
    /// Moves a path drawn in the icon grid into `rect`.
    func fitted(to rect: CGRect) -> Path {
        let s = min(rect.width, rect.height) / Grid.size
        return applying(CGAffineTransform(translationX: -Grid.x, y: -Grid.y)
            .concatenating(CGAffineTransform(scaleX: s, y: s))
            .concatenating(CGAffineTransform(translationX: rect.minX + (rect.width - Grid.size * s) / 2,
                                             y: rect.minY + (rect.height - Grid.size * s) / 2)))
    }
}

/// The candle stem, wick, fork arm and knife arm.
struct FungaCandleF: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        p.addRoundedRect(in: CGRect(x: 416, y: 335, width: 48, height: 435), cornerSize: CGSize(width: 12, height: 12))
        p.addRoundedRect(in: CGRect(x: 436, y: 266, width: 8, height: 75), cornerSize: CGSize(width: 4, height: 4))

        // Fork: handle, neck and four tines.
        p.move(to: CGPoint(x: 460, y: 403))
        p.addLine(to: CGPoint(x: 604, y: 410))
        p.addArc(center: CGPoint(x: 604, y: 419), radius: 9, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
        p.addLine(to: CGPoint(x: 460, y: 435))
        p.addArc(center: CGPoint(x: 460, y: 419), radius: 16, startAngle: .degrees(90), endAngle: .degrees(270), clockwise: false)
        p.closeSubpath()
        p.move(to: CGPoint(x: 598, y: 410))
        p.addCurve(to: CGPoint(x: 652, y: 383), control1: CGPoint(x: 622, y: 410), control2: CGPoint(x: 628, y: 383))
        p.addLine(to: CGPoint(x: 662, y: 383))
        p.addLine(to: CGPoint(x: 662, y: 455))
        p.addLine(to: CGPoint(x: 652, y: 455))
        p.addCurve(to: CGPoint(x: 598, y: 428), control1: CGPoint(x: 628, y: 455), control2: CGPoint(x: 622, y: 428))
        p.closeSubpath()
        for y in [383.0, 401.7, 420.3, 439.0] {
            p.addRoundedRect(in: CGRect(x: 650, y: y, width: 98, height: 16), cornerSize: CGSize(width: 8, height: 8))
        }

        // Knife: handle, bolster and blade.
        p.move(to: CGPoint(x: 460, y: 545))
        p.addLine(to: CGPoint(x: 592, y: 547.5))
        p.addArc(center: CGPoint(x: 592, y: 561), radius: 13.5, startAngle: .degrees(-90), endAngle: .degrees(90), clockwise: false)
        p.addLine(to: CGPoint(x: 460, y: 577))
        p.addArc(center: CGPoint(x: 460, y: 561), radius: 16, startAngle: .degrees(90), endAngle: .degrees(270), clockwise: false)
        p.closeSubpath()
        p.addRoundedRect(in: CGRect(x: 588, y: 542, width: 10, height: 38), cornerSize: CGSize(width: 4, height: 4))
        p.move(to: CGPoint(x: 596, y: 543))
        p.addLine(to: CGPoint(x: 690, y: 543))
        p.addCurve(to: CGPoint(x: 766, y: 569), control1: CGPoint(x: 737, y: 543), control2: CGPoint(x: 766, y: 556))
        p.addCurve(to: CGPoint(x: 748, y: 580), control1: CGPoint(x: 766, y: 577), control2: CGPoint(x: 759, y: 580))
        p.addLine(to: CGPoint(x: 596, y: 580))
        p.closeSubpath()
        return p.fitted(to: rect)
    }
}

/// The candle's flame, sitting in the ring's gap. `inner` is its bright core.
struct FungaFlame: Shape {
    var inner: Bool

    func path(in rect: CGRect) -> Path {
        let (top, bottom, w): (CGFloat, CGFloat, CGFloat) = inner ? (165.5, 268, 35.7) : (71, 276, 69.3)
        let mid = top + (bottom - top) * 0.45
        var p = Path()
        p.move(to: CGPoint(x: 440, y: top))
        p.addCurve(to: CGPoint(x: 440, y: bottom), control1: CGPoint(x: 440 + w, y: mid), control2: CGPoint(x: 440 + w * 0.95, y: bottom))
        p.addCurve(to: CGPoint(x: 440, y: top), control1: CGPoint(x: 440 - w * 0.95, y: bottom), control2: CGPoint(x: 440 - w, y: mid))
        p.closeSubpath()
        return p.fitted(to: rect)
    }
}
