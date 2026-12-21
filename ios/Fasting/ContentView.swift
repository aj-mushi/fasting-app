import SwiftUI
import WebKit

/// The whole interface is the same web app as the iPhone web version, loaded from your server,
/// with a small bridge (Bridge.swift) for the Lock Screen timer, widgets and notifications.
struct ContentView: View {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var web = WebController()
    @State private var covered = false

    var body: some View {
        ZStack {
            Color(Theme.appBackground).ignoresSafeArea()
            WebView(controller: web).ignoresSafeArea()
            if let error = web.loadError {
                VStack(spacing: 14) {
                    Text("Can't reach the app").font(Theme.font(20, .bold)).foregroundStyle(.primary)
                    Text(error).font(Theme.font(15)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    Button("Try again") { web.reload() }
                        .font(Theme.font(16, .bold))
                        .buttonStyle(.borderedProminent)
                        .tint(Theme.accent)
                        .foregroundStyle(Theme.onAccent)
                }
                .padding(32)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(Theme.appBackground))
            }
            // With the app lock on, the app switcher shows this instead of your data.
            if covered {
                ZStack {
                    Color(Theme.appBackground).ignoresSafeArea()
                    Image(systemName: "lock.fill").font(.system(size: 40, weight: .semibold)).foregroundStyle(Theme.accent)
                }
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { web.deliverPendingActions() }
            covered = PrivacyCover.enabled && (phase == .background || (phase == .inactive && !Biometrics.isPrompting))
        }
        .onOpenURL { url in web.open(url) }
        .onAppear { Appearance.applySaved() }
    }
}

struct WebView: UIViewRepresentable {
    let controller: WebController
    func makeUIView(context: Context) -> WKWebView { controller.webView }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

@MainActor
final class WebController: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    @Published var loadError: String?
    let webView: WKWebView
    private let bridge = Bridge()
    private let appURL: URL = {
        let s = Bundle.main.object(forInfoDictionaryKey: "AppURL") as? String ?? ""
        return URL(string: s) ?? URL(string: "https://example.com")!
    }()

    override init() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default() // keeps IndexedDB between launches
        config.limitsNavigationsToAppBoundDomains = false
        config.allowsInlineMediaPlayback = true
        let content = WKUserContentController()
        config.userContentController = content
        webView = WKWebView(frame: .zero, configuration: config)
        super.init()
        content.addScriptMessageHandler(bridge, contentWorld: .page, name: "native")
        bridge.webView = webView
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.isOpaque = false
        webView.backgroundColor = Theme.appBackground
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.scrollView.showsVerticalScrollIndicator = false
        webView.scrollView.showsHorizontalScrollIndicator = false
        webView.allowsBackForwardNavigationGestures = false
        #if DEBUG
        webView.isInspectable = true
        #endif
        webView.load(URLRequest(url: appURL))
        NotificationCenter.default.addObserver(forName: .pendingActionAdded, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.deliverPendingActions() }
        }
    }

    func reload() {
        loadError = nil
        webView.load(URLRequest(url: appURL))
    }

    func deliverPendingActions() { bridge.deliverPendingActions() }

    /// fasting://fast, fasting://analytics ... open that tab; fasting://log/weight opens Log > Weight.
    func open(_ url: URL) {
        guard url.scheme == "fasting", let tab = url.host, tab.allSatisfy({ $0.isLetter }) else { return }
        let sub = url.pathComponents.dropFirst().first ?? ""
        let hash = sub.isEmpty || !sub.allSatisfy({ $0.isLetter }) ? "#/\(tab)" : "#/\(tab)?tab=\(sub)"
        webView.evaluateJavaScript("location.hash = '\(hash)'")
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loadError = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loadError = error.localizedDescription
    }

    // Links to other sites open in Safari; the app itself stays in the web view.
    // Links that ask for a new window (target=_blank, like the privacy policy) open in Safari too,
    // since the web view has no second window to show them in.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .allow }
        if action.targetFrame == nil, url.scheme == "https" || url.scheme == "http" {
            await UIApplication.shared.open(url)
            return .cancel
        }
        if url.host == appURL.host || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { return .allow }
        await UIApplication.shared.open(url)
        return .cancel
    }
}
