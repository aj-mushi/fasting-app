import UIKit

/// "Share your day" (Analytics): the web app sends the finished image as base64 PNG and this
/// opens the iOS share sheet, so it can go to Instagram Stories, WhatsApp, Photos and so on.
@MainActor
enum ShareSheet {
    static func present(_ body: [String: Any]) async -> [String: Any] {
        guard let base64 = body["png"] as? String,
              let data = Data(base64Encoded: base64),
              let image = UIImage(data: data) else {
            return ["ok": false, "error": "Bad image"]
        }
        guard let top = topController() else { return ["ok": false, "error": "No window"] }
        let sheet = UIActivityViewController(activityItems: [image], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = top.view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.maxY - 80, width: 1, height: 1)
        return await withCheckedContinuation { continuation in
            var resumed = false
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                guard !resumed else { return }
                resumed = true
                continuation.resume(returning: ["ok": true, "shared": completed])
            }
            top.present(sheet, animated: true)
        }
    }

    private static func topController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? scenes.first?.windows.first
        var top = window?.rootViewController
        while let next = top?.presentedViewController { top = next }
        return top
    }
}
