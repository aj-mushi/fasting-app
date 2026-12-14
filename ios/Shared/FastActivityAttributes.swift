import ActivityKit
import Foundation

/// The Live Activity shown on the Lock Screen and in the Dynamic Island while a fast runs.
/// The timer and progress bar count by themselves from `start` and `goal`, so the app never
/// has to wake up to update them.
struct FastActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var start: Date
        var goal: Date
        var goalHours: Double
        /// Set when the fast was ended from the Lock Screen, so the activity shows the result.
        var ended: Date?
    }

    var fastId: String
}
