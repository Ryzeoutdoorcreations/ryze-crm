import UIKit
import Capacitor

/// The app's one screen: ryzeos.net, plus RyzeOS's own native plugins.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ClockTrackerPlugin())
        bridge?.registerPluginInstance(DictationPlugin())
        bridge?.registerPluginInstance(ShareImagePlugin())
        bridge?.registerPluginInstance(PrintPagePlugin())
        bridge?.registerPluginInstance(VoiceModePlugin())
        bridge?.registerPluginInstance(FaceIdPlugin())
        bridge?.registerPluginInstance(ARViewPlugin())
        bridge?.registerPluginInstance(YardMeasurePlugin())
        // Feel like an app, not a web page: no rubber-band stretching or sideways sliding of the whole screen.
        // Swipe in from the left edge to go back a page, like Safari and other iPhone apps.
        webView?.allowsBackForwardNavigationGestures = true
        if let scroll = webView?.scrollView {
            scroll.bounces = false
            scroll.alwaysBounceHorizontal = false
            scroll.showsHorizontalScrollIndicator = false
            scroll.contentInsetAdjustmentBehavior = .never
        }
    }
}
