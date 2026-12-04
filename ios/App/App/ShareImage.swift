import Foundation
import UIKit
import Capacitor

/// "Save picture" / "Print" on the builder drawings (src/components/save-drawing-buttons.tsx). Downloads and
/// window.print() do nothing inside the app's web view, so the page hands the PNG here and the app opens
/// Apple's share sheet: Save Image (needs NSPhotoLibraryAddUsageDescription), Print, Save to Files, Messages, Mail…
@objc(ShareImagePlugin)
public class ShareImagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ShareImagePlugin"
    public let jsName = "ShareImage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
    ]

    /// { data: base64 PNG, filename } → resolves { done } once the sheet closes (done = something was picked).
    @objc func share(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else {
            call.reject("No picture to share."); return
        }
        let raw = call.getString("filename") ?? "drawing.png"
        let name = raw.replacingOccurrences(of: "/", with: "-")
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(name.isEmpty ? "drawing.png" : name)
        do { try data.write(to: url, options: .atomic) } catch { call.reject("Couldn't make the picture."); return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("The app isn't ready."); return }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            // On iPad the sheet is a popover and must point at something, or the app crashes.
            if let pop = sheet.popoverPresentationController, let view = vc.view {
                pop.sourceView = view
                pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                pop.permittedArrowDirections = []
            }
            sheet.completionWithItemsHandler = { _, done, _, _ in call.resolve(["done": done]) }
            vc.present(sheet, animated: true)
        }
    }
}
