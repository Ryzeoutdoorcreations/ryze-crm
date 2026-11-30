import UIKit
import Capacitor

/// The app's one screen: ryzeos.net, plus RyzeOS's own native plugins.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(ClockTrackerPlugin())
    }
}
