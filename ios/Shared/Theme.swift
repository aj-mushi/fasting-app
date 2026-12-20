import SwiftUI
import UIKit

/// Same look as the web app: Open Sans on dark teal. The Live Activity stays dark; Home Screen
/// widgets and the app itself follow Light / Dark (see Appearance in Bridge.swift).
enum Theme {
    /// Behind the web view: the web app's --bg in light and dark.
    static let appBackground = UIColor { traits in
        traits.userInterfaceStyle == .light
            ? UIColor(red: 0xf3 / 255, green: 0xf7 / 255, blue: 0xf6 / 255, alpha: 1)
            : UIColor(red: 0x0a / 255, green: 0x14 / 255, blue: 0x16 / 255, alpha: 1)
    }
    static let bg = Color(hex: 0x0a1416)
    static let card = Color(hex: 0x11201f)
    static let track = Color(hex: 0x182d2c)
    static let text = Color(hex: 0xe6f2f0)
    static let muted = Color(hex: 0x88a3a0)
    static let accent = Color(hex: 0x14b8a6)
    static let accent2 = Color(hex: 0x5eead4)
    static let accentDeep = Color(hex: 0x0d9488)
    static let ok = Color(hex: 0x3ccf91)
    static let onAccent = Color(hex: 0x022c27)
    static let water = Color(hex: 0x3aa8ff)
    static let onWater = Color(hex: 0x04213a)
    static let food = Color(hex: 0xb98bff)
    static let steps = Color(hex: 0xff6b81)
    static let eat = Color(hex: 0xffb347)
    static let lap = Color(hex: 0x7c7cff)

    // Home Screen widgets: light or dark to match the phone.
    static let wText = Color(light: 0x0f2422, dark: 0xe6f2f0)
    static let wMuted = Color(light: 0x5a7471, dark: 0x88a3a0)
    static let wTrack = Color(UIColor { $0.userInterfaceStyle == .light ? UIColor(red: 15 / 255, green: 36 / 255, blue: 34 / 255, alpha: 0.09) : UIColor(white: 1, alpha: 0.08) })
    /// Teal for text: brighter on dark, deeper on light so it stays readable.
    static let wAccentText = Color(light: 0x0d9488, dark: 0x5eead4)
    static let wTop = Color(light: 0xffffff, dark: 0x142c2b)
    static let wBottom = Color(light: 0xf1f8f6, dark: 0x0a1416)
    static let wIdeaTop = Color(light: 0xfff7ec, dark: 0x2a1f12)
    static let wIdeaBottom = Color(light: 0xffffff, dark: 0x11201f)

    static func font(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .custom("Open Sans", size: size).weight(weight)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255)
    }

    init(light: UInt32, dark: UInt32) {
        func ui(_ h: UInt32) -> UIColor {
            UIColor(red: CGFloat((h >> 16) & 0xff) / 255, green: CGFloat((h >> 8) & 0xff) / 255, blue: CGFloat(h & 0xff) / 255, alpha: 1)
        }
        self.init(UIColor { $0.userInterfaceStyle == .light ? ui(light) : ui(dark) })
    }
}

/// "16h", "36h", "16.5h"
func goalLabel(_ hours: Double) -> String {
    hours.rounded() == hours ? "\(Int(hours))h" : String(format: "%.1fh", hours)
}
