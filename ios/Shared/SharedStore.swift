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

    struct PendingAction: Codable {
        var type: String // "endFast"
        var id: String
        var at: Date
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
