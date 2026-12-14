import SwiftUI
import UIKit

/// Same look as the web app: Open Sans on dark teal. Widgets and the Live Activity stay dark;
/// the app itself follows the Light / Dark / System choice (see Appearance in Bridge.swift).
enum Theme {
    /// Behind the web view: the web app's --bg in light and dark.
    static let appBackground = UIColor { traits in
        traits.userInterfaceStyle == .light
            ? UIColor(red: 0xf3 / 255, green: 0xf7 / 255, blue: 0xf6 / 255, alpha: 1)
            : UIColor(red: 0x0a / 255, green: 0x14 / 255, blue: 0x16 / 255, alpha: 1)
    }
    static let bg = Color(red: 0x0a / 255, green: 0x14 / 255, blue: 0x16 / 255)
    static let card = Color(red: 0x11 / 255, green: 0x20 / 255, blue: 0x1f / 255)
    static let track = Color(red: 0x18 / 255, green: 0x2d / 255, blue: 0x2c / 255)
    static let text = Color(red: 0xe6 / 255, green: 0xf2 / 255, blue: 0xf0 / 255)
    static let muted = Color(red: 0x88 / 255, green: 0xa3 / 255, blue: 0xa0 / 255)
    static let accent = Color(red: 0x14 / 255, green: 0xb8 / 255, blue: 0xa6 / 255)
    static let accent2 = Color(red: 0x5e / 255, green: 0xea / 255, blue: 0xd4 / 255)
    static let ok = Color(red: 0x3c / 255, green: 0xcf / 255, blue: 0x91 / 255)
    static let onAccent = Color(red: 0x02 / 255, green: 0x2c / 255, blue: 0x27 / 255)

    static func font(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .custom("Open Sans", size: size).weight(weight)
    }
}

/// "16h", "36h", "16.5h"
func goalLabel(_ hours: Double) -> String {
    hours.rounded() == hours ? "\(Int(hours))h" : String(format: "%.1fh", hours)
}
