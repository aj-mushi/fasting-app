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
        return await share([image])
    }

    /// "Export for your doctor" (You page): { name, text } saves a text file such as a CSV;
    /// { name, html } turns a printable HTML page into a PDF first. Both open the share sheet,
    /// so the file can go to Files, Mail or WhatsApp.
    static func shareFile(_ body: [String: Any]) async -> [String: Any] {
        let name = (body["name"] as? String).map { ($0 as NSString).lastPathComponent } ?? "Funga export"
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        do {
            if let html = body["html"] as? String {
                try pdf(from: html).write(to: url, options: .atomic)
            } else if let text = body["text"] as? String {
                try Data(text.utf8).write(to: url, options: .atomic)
            } else {
                return ["ok": false, "error": "Nothing to share"]
            }
        } catch {
            return ["ok": false, "error": error.localizedDescription]
        }
        return await share([url])
    }

    /// A4 pages with 36 pt margins, rendered by UIKit's print system (no web view needed).
    private static func pdf(from html: String) -> Data {
        let formatter = UIMarkupTextPrintFormatter(markupText: html)
        let renderer = UIPrintPageRenderer()
        renderer.addPrintFormatter(formatter, startingAtPageAt: 0)
        let page = CGRect(x: 0, y: 0, width: 595.2, height: 841.8)
        renderer.setValue(page, forKey: "paperRect")
        renderer.setValue(page.insetBy(dx: 36, dy: 36), forKey: "printableRect")
        let data = NSMutableData()
        UIGraphicsBeginPDFContextToData(data, page, nil)
        renderer.prepare(forDrawingPages: NSRange(location: 0, length: renderer.numberOfPages))
        for i in 0..<renderer.numberOfPages {
            UIGraphicsBeginPDFPage()
            renderer.drawPage(at: i, in: UIGraphicsGetPDFContextBounds())
        }
        UIGraphicsEndPDFContext()
        return data as Data
    }

    private static func share(_ items: [Any]) async -> [String: Any] {
        guard let top = topController() else { return ["ok": false, "error": "No window"] }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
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
