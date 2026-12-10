import Foundation
import UIKit
import Capacitor
import QuickLook
import ARKit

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

/// "Print" on invoices, purchase orders, proposals and certificates (src/components/print-button.tsx).
/// window.print() does nothing inside the app's web view, so the app prints the screen itself with Apple's
/// print sheet (AirPrint, or pinch out on the preview › Share › Save to Files for a PDF). The page's
/// print styles apply, so the top bar, bottom tabs and buttons are left out.
@objc(PrintPagePlugin)
public class PrintPagePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PrintPagePlugin"
    public let jsName = "PrintPage"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "printPage", returnType: CAPPluginReturnPromise),
    ]

    /// { name } → resolves { done } once the print sheet closes (done = it printed or saved).
    @objc func printPage(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let web = self.bridge?.webView, let vc = self.bridge?.viewController, let view = vc.view else {
                call.reject("The app isn't ready."); return
            }
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = call.getString("name") ?? "RyzeOS"
            let printer = UIPrintInteractionController.shared
            printer.printInfo = info
            printer.printFormatter = web.viewPrintFormatter()
            let finished: UIPrintInteractionController.CompletionHandler = { _, done, error in
                if let error = error { call.reject(error.localizedDescription) } else { call.resolve(["done": done]) }
            }
            if UIDevice.current.userInterfaceIdiom == .pad {
                // On iPad the print sheet is a popover and must point at something.
                let spot = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                printer.present(from: spot, in: view, animated: true, completionHandler: finished)
            } else {
                printer.present(animated: true, completionHandler: finished)
            }
        }
    }
}

/// "View in your yard" on the pergola, BBQ island and site drawing 3D (src/lib/ar-view.ts). The page builds a .usdz model
/// of the design and hands it here; the app opens Apple's AR Quick Look so the rep can place it in the yard with the
/// camera. The web view can't open AR itself (Safari can). Real size is locked: no pinching it bigger or smaller.
@objc(ARViewPlugin)
public class ARViewPlugin: CAPPlugin, CAPBridgedPlugin, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
    public let identifier = "ARViewPlugin"
    public let jsName = "ARView"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
    ]
    private var fileURL: URL?
    private var pending: CAPPluginCall?

    /// { data: base64 .usdz, name } → resolves { done } once the AR view is closed.
    @objc func show(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else {
            call.reject("No model to show."); return
        }
        var name = (call.getString("name") ?? "Design.usdz").replacingOccurrences(of: "/", with: "-")
        if !name.lowercased().hasSuffix(".usdz") { name += ".usdz" }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("ar", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent(name)
        do { try data.write(to: url, options: .atomic) } catch { call.reject("Couldn't make the model."); return }
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else { call.reject("The app isn't ready."); return }
            self.pending?.resolve(["done": false])
            self.fileURL = url
            self.pending = call
            let preview = QLPreviewController()
            preview.dataSource = self
            preview.delegate = self
            preview.modalPresentationStyle = .fullScreen
            vc.present(preview, animated: true)
        }
    }

    public func numberOfPreviewItems(in controller: QLPreviewController) -> Int { fileURL == nil ? 0 : 1 }

    public func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
        let item = ARQuickLookPreviewItem(fileAt: fileURL!)
        item.allowsContentScaling = false // real size
        return item
    }

    public func previewControllerDidDismiss(_ controller: QLPreviewController) {
        pending?.resolve(["done": true])
        pending = nil
        if let url = fileURL { try? FileManager.default.removeItem(at: url) }
        fileURL = nil
    }
}
