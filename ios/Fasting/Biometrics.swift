import Foundation
import LocalAuthentication

/// Face ID / Touch ID for the app lock (public/js/lock.js). The PIN itself lives in the web app;
/// this only answers "is the owner holding the phone?".
@MainActor
enum Biometrics {
    /// True while the system Face ID prompt is up, so the privacy cover doesn't hide it.
    static var isPrompting = false

    static func handle(_ body: [String: Any]) async -> [String: Any] {
        switch body["action"] as? String {
        case "status":
            return status()
        case "unlock":
            return await unlock(reason: body["reason"] as? String ?? "Unlock Fasting")
        default:
            return ["ok": false, "error": "Unknown action"]
        }
    }

    private static func status() -> [String: Any] {
        let context = LAContext()
        var error: NSError?
        let available = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
        let kind: String?
        switch context.biometryType {
        case .faceID: kind = "Face ID"
        case .touchID: kind = "Touch ID"
        case .opticID: kind = "Optic ID"
        default: kind = nil
        }
        return ["available": available && kind != nil, "kind": kind as Any]
    }

    private static func unlock(reason: String) async -> [String: Any] {
        let context = LAContext()
        context.localizedFallbackTitle = "Enter PIN" // returns to the PIN pad
        context.localizedCancelTitle = "Cancel"
        isPrompting = true
        defer { isPrompting = false }
        do {
            let ok = try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: reason)
            return ["ok": ok]
        } catch let error as LAError {
            return ["ok": false, "error": error.code == .userFallback ? "fallback" : error.localizedDescription]
        } catch {
            return ["ok": false, "error": error.localizedDescription]
        }
    }
}

/// Whether the app lock is on, saved so the app switcher preview can be hidden even before
/// the web app has loaded.
enum PrivacyCover {
    private static let key = "appLockOn"
    static var enabled: Bool {
        get { UserDefaults.standard.bool(forKey: key) }
        set { UserDefaults.standard.set(newValue, forKey: key) }
    }
}
