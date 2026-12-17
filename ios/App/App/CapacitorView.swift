import SwiftUI
import Capacitor
import WebKit

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CAPBridgeViewController {
        GameController()
    }

    func updateUIViewController(_ controller: CAPBridgeViewController, context: Context) {}
}

private final class GameController: CAPBridgeViewController {
    private let feedback = GameFeedback()

    override func capacitorDidLoad() {
        guard let webView else { return }
        webView.configuration.userContentController.addScriptMessageHandler(
            feedback, contentWorld: .page, name: "megacars"
        )
        let back = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(swipeBack))
        back.edges = .left
        webView.addGestureRecognizer(back)
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted),
                                               name: UIApplication.willResignActiveNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(activated),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    @objc private func activated() {
        webView?.evaluateJavaScript("window.dispatchEvent(new Event('megacars-active'))")
    }

    @objc private func interrupted() {
        feedback.stop()
        webView?.evaluateJavaScript("window.dispatchEvent(new Event('megacars-pause'))")
    }

    @objc private func swipeBack(_ gesture: UIScreenEdgePanGestureRecognizer) {
        if gesture.state == .ended, gesture.translation(in: view).x > 44 {
            sendBack()
        }
    }

    override func accessibilityPerformEscape() -> Bool {
        sendBack()
        return true
    }

    private func sendBack() {
        webView?.evaluateJavaScript("window.dispatchEvent(new Event('megacars-back'))")
    }
}

// WKWebView has no Vibration API. Clipboard writes from the game's next
// animation frame can also fall outside WebKit's user activation window.
private final class GameFeedback: NSObject, WKScriptMessageHandlerWithReply {
    private let impact = UIImpactFeedbackGenerator(style: .rigid)
    private var repeatImpact: DispatchWorkItem?

    func stop() {
        repeatImpact?.cancel()
        repeatImpact = nil
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "capacitor", origin.host == "localhost" else {
            replyHandler(nil, "Unexpected game origin")
            return
        }
        if let pattern = message.body as? [Int], pattern.count == 1 || pattern.count == 3,
           pattern.allSatisfy({ (0...500).contains($0) }) {
            stop()
            if pattern[0] > 0, UIApplication.shared.applicationState == .active {
                pulse(pattern[0])
                if pattern.count == 3 {
                    let next = DispatchWorkItem { [weak self] in self?.pulse(pattern[2]) }
                    repeatImpact = next
                    DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(pattern[0] + pattern[1]), execute: next)
                }
            }
        } else if let link = message.body as? String, let url = URL(string: link),
                  let scheme = url.scheme, ["http", "https"].contains(scheme), url.host != nil {
            UIPasteboard.general.string = link
        } else {
            replyHandler(nil, "Invalid feedback pattern or link")
            return
        }
        replyHandler(nil, nil)
    }

    private func pulse(_ duration: Int) {
        impact.impactOccurred(intensity: min(1, CGFloat(duration) / 100))
    }
}
