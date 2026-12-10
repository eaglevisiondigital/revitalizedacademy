import SwiftUI
import UIKit
import WebKit

@main
struct RVAHealthPreviewApp: App {
    var body: some Scene {
        WindowGroup {
            PreviewView()
                .ignoresSafeArea(edges: .bottom)
        }
    }
}

private struct PreviewView: UIViewRepresentable {
    func makeCoordinator() -> PreviewCoordinator { PreviewCoordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let coordinator = context.coordinator
        let content = WKUserContentController()
        content.addScriptMessageHandler(coordinator, contentWorld: .page, name: PreviewCoordinator.channel)
        content.addUserScript(WKUserScript(source: PreviewCoordinator.bootstrap,
                                          injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let configuration = WKWebViewConfiguration()
        configuration.userContentController = content
        configuration.limitsNavigationsToAppBoundDomains = true
        configuration.allowsInlineMediaPlayback = true
        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = coordinator
        guard let url = URL(string: "https://\(HealthBridgePolicy.hostname)/member/app/#devices") else {
            preconditionFailure("The configured preview URL is invalid")
        }
        webView.load(URLRequest(url: url))
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {}

    static func dismantleUIView(_ webView: WKWebView, coordinator: PreviewCoordinator) {
        webView.configuration.userContentController.removeScriptMessageHandler(forName: PreviewCoordinator.channel, contentWorld: .page)
        webView.navigationDelegate = nil
    }
}

@MainActor
private final class PreviewCoordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
    static let channel = "rvaWearable"
    private let reader = HealthKitReader()
    private var busy = false

    static let bootstrap = """
    (() => {
      const call = (action, payload = {}) =>
        window.webkit.messageHandlers.rvaWearable.postMessage({ action, payload });
      Object.defineProperty(window, 'RVAWearableBridge', {
        value: Object.freeze({
          version: 1,
          getStatus: () => call('getStatus'),
          requestPermissions: (payload) => call('requestPermissions', payload),
          readSamples: (payload) => call('readSamples', payload),
          openSettings: () => call('openSettings')
        }),
        writable: false, configurable: false
      });
    })();
    """

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard navigationAction.targetFrame?.isMainFrame == true,
              HealthBridgePolicy.permits(navigationAction.request.url) else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard navigationResponse.isForMainFrame, navigationResponse.canShowMIMEType,
              HealthBridgePolicy.permits(navigationResponse.response.url) else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.name == Self.channel, message.frameInfo.isMainFrame,
              HealthBridgePolicy.permits(scheme: origin.protocol, host: origin.host, port: origin.port),
              let body = message.body as? [String: Any], let action = body["action"] as? String,
              let payload = body["payload"] as? [String: Any] else {
            replyHandler(nil, "The wearable bridge request was not authorized.")
            return
        }

        switch action {
        case "getStatus":
            replyHandler(reader.status(), nil)
        case "openSettings":
            if let url = URL(string: UIApplication.openSettingsURLString) {
                UIApplication.shared.open(url)
            }
            replyHandler(true, nil)
        case "requestPermissions", "readSamples":
            guard !busy, let signals = payload["signals"] as? [String], (1...24).contains(signals.count),
                  signals.allSatisfy({ !$0.isEmpty && $0.count <= 48 }) else {
                replyHandler(nil, "Choose supported readings and try again after the current request finishes.")
                return
            }
            busy = true
            Task {
                defer { busy = false }
                do {
                    let result: [String: Any]
                    if action == "requestPermissions" {
                        result = try await reader.requestPermissions(signals)
                    } else {
                        guard let since = payload["since"] as? String, since.count <= 40 else {
                            throw HealthKitReaderError.invalidPeriod
                        }
                        result = try await reader.read(signals, since: since)
                    }
                    replyHandler(result, nil)
                } catch {
                    // Native errors can contain device or account information. Return only safe text.
                    replyHandler(nil, (error as? HealthKitReaderError)?.errorDescription ?? "Apple Health could not finish this request.")
                }
            }
        default:
            replyHandler(nil, "The wearable bridge operation is unavailable.")
        }
    }
}
