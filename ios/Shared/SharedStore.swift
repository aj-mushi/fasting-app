import Foundation

/// Small amount of state shared between the app, its App Intents and the widgets through the
/// App Group container. The web app's IndexedDB stays the source of truth; this is a mirror.
enum SharedStore {
    static let groupId: String = Bundle.main.object(forInfoDictionaryKey: "AppGroupId") as? String ?? "group.fasting"
    static var defaults: UserDefaults { UserDefaults(suiteName: groupId) ?? .standard }

    struct ActiveFast: Codable, Equatable {
        var id: String
        var start: Date
        var goalHours: Double
        var goal: Date { start.addingTimeInterval(goalHours * 3600) }
    }

    /// A tap on a widget, the Lock Screen or Control Center, waiting for the web app to record it.
    struct PendingAction: Codable {
        var type: String // "endFast", "startFast", "extendFast", "addWater", "addWeight"
        var id: String
        var at: Date
        var ml: Double?
        var hours: Double?
        var kg: Double?
    }

    static var activeFast: ActiveFast? {
        get { decode(ActiveFast.self, "activeFast") }
        set { encode(newValue, "activeFast") }
    }

    static var lastEnd: Date? {
        get { defaults.object(forKey: "lastEnd") as? Date }
        set { defaults.set(newValue, forKey: "lastEnd") }
    }

    static var pendingActions: [PendingAction] {
        get { decode([PendingAction].self, "pendingActions") ?? [] }
        set { encode(newValue, "pendingActions") }
    }

    static func addPending(_ action: PendingAction) {
        var list = pendingActions
        list.append(action)
        pendingActions = list
    }

    /// Today's numbers for the Home Screen widgets, sent by the web app (public/js/lib/widgets.js).
    static var widgetData: WidgetData? {
        get { decode(WidgetData.self, "widgetData") }
        set { encode(newValue, "widgetData") }
    }

    /// Set by the app (not the widget extension) so App Intents running in the app's process can
    /// start or update the Live Activity after changing the fast.
    static var onFastChanged: ((ActiveFast?) async -> Void)?

    private static func decode<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
        guard let data = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    private static func encode<T: Encodable>(_ value: T?, _ key: String) {
        if let value, let data = try? JSONEncoder().encode(value) {
            defaults.set(data, forKey: key)
        } else {
            defaults.removeObject(forKey: key)
        }
    }
}

/// Same shape as widgetData() in public/js/lib/widgets.js. Times are milliseconds since 1970.
struct WidgetData: Codable, Equatable {
    struct Water: Codable, Equatable { var ml: Double; var goalMl: Double; var glassMl: Double; var unit: String }
    struct Kcal: Codable, Equatable { var eaten: Double; var goal: Double }
    struct Steps: Codable, Equatable { var value: Double; var goal: Double }
    struct Weight: Codable, Equatable {
        var unit: String
        var latestKg: Double
        var latestAt: Double
        var firstKg: Double
        var firstAt: Double
        var goalKg: Double?
        var points: [Double]
    }
    struct Streak: Codable, Equatable { var days: Int; var best: Int; var week: [Double?]; var fasts30: Int; var avgHours: Double }
    struct Idea: Codable, Equatable { var name: String; var emoji: String; var kcal: Double; var protein: Double }

    var updatedAt: Double
    var day: String
    var fastGoalHours: Double
    var water: Water
    var kcal: Kcal
    var steps: Steps?
    var weight: Weight?
    var streak: Streak
    var heat: [Double]
    var idea: Idea?

    static func dayKey(_ date: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// Whether today's totals (water, calories, steps) are for the day of `date`.
    func isToday(_ date: Date) -> Bool { day == Self.dayKey(date) }

    static let empty = WidgetData(
        updatedAt: 0, day: "", fastGoalHours: 16,
        water: .init(ml: 0, goalMl: 2500, glassMl: 250, unit: "ml"),
        kcal: .init(eaten: 0, goal: 2000), steps: nil, weight: nil,
        streak: .init(days: 0, best: 0, week: Array(repeating: nil, count: 7), fasts30: 0, avgHours: 0),
        heat: [], idea: nil)

    /// Made-up numbers for the widget gallery.
    static let sample = WidgetData(
        updatedAt: 0, day: dayKey(.now), fastGoalHours: 18,
        water: .init(ml: 1750, goalMl: 2500, glassMl: 250, unit: "ml"),
        kcal: .init(eaten: 0, goal: 1900), steps: .init(value: 6420, goal: 10000),
        weight: .init(unit: "kg", latestKg: 84.2, latestAt: 0, firstKg: 87.9, firstAt: Date.now.addingTimeInterval(-30 * 86400).timeIntervalSince1970 * 1000,
                      goalKg: 78, points: [87.9, 87.6, 87.8, 87.2, 86.9, 87.0, 86.4, 86.1, 86.3, 85.7, 85.5, 85.1, 85.3, 84.8, 84.6, 84.2]),
        streak: .init(days: 12, best: 19, week: [1, 1, 1, 1, 1, 0.8, nil], fasts30: 31, avgHours: 16.9),
        heat: [16, 18, 0, 16, 20, 14, 16, 17, 16, 18, 16, 0, 24, 16, 18, 16, 16, 19, 16, 13, 18, 16, 20, 16, 18, 16, 16, 17, 18, 16, 17, 16, 14.5, 16, 14.5],
        idea: .init(name: "Yoghurt with mango and dates", emoji: "🥭", kcal: 420, protein: 28))
}
