import Foundation

/// Rough stages of a fast, by hours since the last meal. These are commonly quoted times, not
/// exact for everyone; they give the timer something to look forward to.
struct FastZone: Equatable {
    let name: String
    let short: String
    let from: Double
    let to: Double

    static let all: [FastZone] = [
        .init(name: "Fed", short: "FED", from: 0, to: 4),
        .init(name: "Settling", short: "SETTLING", from: 4, to: 12),
        .init(name: "Fat burning", short: "FAT BURN", from: 12, to: 18),
        .init(name: "Ketosis", short: "KETOSIS", from: 18, to: 24),
        .init(name: "Autophagy", short: "AUTOPHAGY", from: 24, to: 72),
    ]

    static func at(hours: Double) -> FastZone {
        all.last(where: { hours >= $0.from }) ?? all[0]
    }

    static func next(after hours: Double) -> FastZone? {
        all.first(where: { $0.from > hours })
    }

    /// Hours the zone bar spans: a day, or a day and a half once past 24 hours.
    static func scale(hours: Double, goal: Double) -> Double {
        max(hours, goal) >= 24 ? 36 : 24
    }

    /// The zones shown on a bar of `scale` hours.
    static func shown(scale: Double) -> [FastZone] {
        all.filter { $0.from < scale }
    }
}

/// "3h 28m", "45m"
func durationLabel(_ seconds: Double) -> String {
    let m = max(0, Int(seconds / 60))
    return m >= 60 ? "\(m / 60)h \(m % 60)m" : "\(m)m"
}
