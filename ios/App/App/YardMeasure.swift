import ARKit
import AVFoundation
import Capacitor
import SceneKit
import UIKit

/// "Measure with the camera" on site drawings (src/lib/camera-measure.ts, David 2026-12-26): the rep walks the yard with the
/// iPad, aims at each corner on the ground and drops a point; then the same for the house, patio and walls. The corners go
/// back to the page in meters and become a to-scale drawing.
///
/// It uses ordinary ARKit ground tracking, so it works on iPad Airs (no LiDAR) as well as iPad Pros. Nothing is corrected
/// here: the page does the closing-error and taped-side math, so it can be fixed without a new App Store version.
@objc(YardMeasurePlugin)
public class YardMeasurePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "YardMeasurePlugin"
    public let jsName = "YardMeasure"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "measure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
    ]

    /// { ref } → opens the camera. Resolves { done, result? } when the rep taps Done or closes it.
    @objc func measure(_ call: CAPPluginCall) {
        let ref = call.getString("ref") ?? ""
        guard ARWorldTrackingConfiguration.isSupported else {
            call.reject("This device can't measure with the camera.", "UNSUPPORTED"); return
        }
        AVCaptureDevice.requestAccess(for: .video) { allowed in
            DispatchQueue.main.async {
                guard allowed else {
                    call.reject("Camera is off for RyzeOS. Turn it on in Settings > Apps > RyzeOS > Camera.", "NO_CAMERA"); return
                }
                guard let vc = self.bridge?.viewController, vc.presentedViewController == nil else {
                    call.reject("The app isn't ready."); return
                }
                let screen = YardMeasureViewController()
                screen.modalPresentationStyle = .fullScreen
                screen.onFinish = { result in
                    guard var out = result else { call.resolve(["done": false]); return }
                    out["ref"] = ref
                    // Kept on the iPad until the page says it's on the drawing: if the page had to reload while the
                    // camera was open, the walk around the yard isn't lost.
                    Self.store(out)
                    call.resolve(["done": true, "result": out])
                }
                vc.present(screen, animated: true)
            }
        }
    }

    /// { ref } → { result? }: a measurement for this drawing that never made it onto the page.
    @objc func pending(_ call: CAPPluginCall) {
        guard let data = try? Data(contentsOf: Self.file),
              let saved = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              saved["ref"] as? String == call.getString("ref"),
              let result = JSTypes.coerceDictionaryToJSObject(saved) else { call.resolve([:]); return }
        call.resolve(["result": result])
    }

    @objc func clear(_ call: CAPPluginCall) {
        try? FileManager.default.removeItem(at: Self.file)
        call.resolve()
    }

    private static var file: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("yard-measure.json")
    }

    private static func store(_ result: JSObject) {
        guard let data = try? JSONSerialization.data(withJSONObject: result) else { return }
        try? data.write(to: file, options: .atomic)
    }
}

/// What the rep is walking around.
private enum MeasureKind: String, CaseIterable {
    case yard, house, patio, wall
    var title: String {
        switch self {
        case .yard: return "Yard"
        case .house: return "House"
        case .patio: return "Patio"
        case .wall: return "Wall / fence"
        }
    }
    /// Walls and fences are a line; the rest go all the way round.
    var closed: Bool { self != .wall }
    var minPoints: Int { closed ? 3 : 2 }
    var color: UIColor {
        switch self {
        case .yard: return .systemGreen
        case .house: return .systemOrange
        case .patio: return .systemTeal
        case .wall: return .systemPink
        }
    }
}

/// Corners are ARKit anchors, so when ARKit corrects its map of the yard the corners move with it.
private struct MeasureShape {
    var kind: MeasureKind
    var points: [ARAnchor] = []
    /// The first corner measured again after walking all the way round.
    var check: ARAnchor?
}

final class YardMeasureViewController: UIViewController, ARSessionDelegate {
    var onFinish: ((JSObject?) -> Void)?

    private enum Mode { case drop, check }
    private enum Collecting { case corner, check }

    /// Aiming from further away than this makes the corner a guess (the angle to the ground gets too flat).
    private let maxReach: Float = 3.7 // about 12 ft
    private let samplesPerPoint = 12

    private let sceneView = ARSCNView()
    private let coaching = ARCoachingOverlayView()
    private let drawn = SCNNode()
    private let reticle = SCNNode()
    private let liveLine = SCNNode()

    private let hint = InsetLabel()
    private let bigNumber = UILabel()
    private let smallNumber = UILabel()
    private let kindPicker = UISegmentedControl(items: MeasureKind.allCases.map { $0.title })
    private let dropButton = UIButton(type: .system)
    private let undoButton = UIButton(type: .system)
    private let finishButton = UIButton(type: .system)
    private let doneButton = UIButton(type: .system)
    private let closeButton = UIButton(type: .system)

    private var shapes: [MeasureShape] = []
    private var current = MeasureShape(kind: .yard)
    private var positions: [UUID: simd_float3] = [:]
    private var mode: Mode = .drop

    private var hit: simd_float3?
    private var reach: Float = 0
    private var trackingProblem: String? = "Starting the camera…"
    private var trackingLosses = 0
    private var wasTracking = false
    private var collecting: Collecting?
    private var samples: [simd_float3] = []
    private var collectStarted: TimeInterval = 0
    private var needsRedraw = false
    private var lastRedraw: TimeInterval = 0
    /// A message that stays up for a few seconds over the usual hint.
    private var notice: (text: String, until: Date)?

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }

    // MARK: Screen

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        overrideUserInterfaceStyle = .dark

        sceneView.translatesAutoresizingMaskIntoConstraints = false
        sceneView.session.delegate = self
        sceneView.automaticallyUpdatesLighting = false
        view.addSubview(sceneView)
        coaching.translatesAutoresizingMaskIntoConstraints = false
        coaching.session = sceneView.session
        coaching.goal = .horizontalPlane
        coaching.activatesAutomatically = true
        coaching.isUserInteractionEnabled = false
        view.addSubview(coaching)
        for v in [sceneView, coaching] as [UIView] {
            NSLayoutConstraint.activate([
                v.topAnchor.constraint(equalTo: view.topAnchor), v.bottomAnchor.constraint(equalTo: view.bottomAnchor),
                v.leadingAnchor.constraint(equalTo: view.leadingAnchor), v.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            ])
        }
        buildScene()
        buildControls()
        refresh()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true
        let config = ARWorldTrackingConfiguration()
        config.worldAlignment = .gravity
        config.planeDetection = [.horizontal]
        sceneView.session.run(config)
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        UIApplication.shared.isIdleTimerDisabled = false
        sceneView.session.pause()
    }

    private func buildScene() {
        sceneView.scene.rootNode.addChildNode(drawn)
        let ring = SCNTorus(ringRadius: 0.07, pipeRadius: 0.006)
        ring.materials = [Self.flat(.white)]
        reticle.addChildNode(SCNNode(geometry: ring))
        let dot = SCNSphere(radius: 0.012)
        dot.materials = [Self.flat(.white)]
        reticle.addChildNode(SCNNode(geometry: dot))
        reticle.isHidden = true
        sceneView.scene.rootNode.addChildNode(reticle)
        let line = SCNCylinder(radius: 0.008, height: 1)
        line.materials = [Self.flat(.white)]
        liveLine.geometry = line
        liveLine.isHidden = true
        sceneView.scene.rootNode.addChildNode(liveLine)
    }

    private func buildControls() {
        hint.font = .systemFont(ofSize: 18, weight: .semibold)
        hint.textColor = .white
        hint.numberOfLines = 0
        hint.textAlignment = .center
        hint.backgroundColor = UIColor.black.withAlphaComponent(0.72)
        hint.layer.cornerRadius = 14
        hint.clipsToBounds = true

        bigNumber.font = .monospacedDigitSystemFont(ofSize: 34, weight: .bold)
        smallNumber.font = .monospacedDigitSystemFont(ofSize: 16, weight: .medium)
        for l in [bigNumber, smallNumber] { l.textColor = .white; l.textAlignment = .center; l.adjustsFontSizeToFitWidth = true }

        kindPicker.selectedSegmentIndex = 0
        kindPicker.setTitleTextAttributes([.font: UIFont.systemFont(ofSize: 15, weight: .semibold)], for: .normal)
        kindPicker.addTarget(self, action: #selector(kindChanged), for: .valueChanged)

        style(dropButton, "Drop corner", filled: true)
        style(undoButton, "Undo", filled: false)
        style(finishButton, "Finish outline", filled: false)
        style(doneButton, "Done", filled: true)
        style(closeButton, "Close", filled: false)
        dropButton.addTarget(self, action: #selector(dropTapped), for: .touchUpInside)
        undoButton.addTarget(self, action: #selector(undoTapped), for: .touchUpInside)
        finishButton.addTarget(self, action: #selector(finishTapped), for: .touchUpInside)
        doneButton.addTarget(self, action: #selector(doneTapped), for: .touchUpInside)
        closeButton.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)

        let actions = UIStackView(arrangedSubviews: [undoButton, finishButton])
        actions.spacing = 10
        actions.distribution = .fillEqually
        let panel = UIStackView(arrangedSubviews: [bigNumber, smallNumber, kindPicker, actions])
        panel.axis = .vertical
        panel.spacing = 10
        panel.isLayoutMarginsRelativeArrangement = true
        panel.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 14, leading: 16, bottom: 14, trailing: 16)
        panel.backgroundColor = UIColor.black.withAlphaComponent(0.72)
        panel.layer.cornerRadius = 20

        for v in [hint, panel, doneButton, closeButton] as [UIView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(v)
        }
        let safe = view.safeAreaLayoutGuide
        let wide = panel.widthAnchor.constraint(equalToConstant: 520)
        wide.priority = .defaultHigh
        NSLayoutConstraint.activate([
            closeButton.topAnchor.constraint(equalTo: safe.topAnchor, constant: 12),
            closeButton.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 16),
            doneButton.topAnchor.constraint(equalTo: safe.topAnchor, constant: 12),
            doneButton.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -16),
            hint.topAnchor.constraint(equalTo: closeButton.bottomAnchor, constant: 12),
            hint.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            hint.widthAnchor.constraint(lessThanOrEqualToConstant: 560),
            hint.leadingAnchor.constraint(greaterThanOrEqualTo: safe.leadingAnchor, constant: 16),
            panel.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            panel.leadingAnchor.constraint(greaterThanOrEqualTo: safe.leadingAnchor, constant: 12),
            panel.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -12),
            wide,
        ])
        if UIDevice.current.userInterfaceIdiom == .pad {
            // An iPad is held by its sides, so the button goes under the right thumb.
            dropButton.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(dropButton)
            NSLayoutConstraint.activate([
                dropButton.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -16),
                dropButton.centerYAnchor.constraint(equalTo: safe.centerYAnchor),
                dropButton.widthAnchor.constraint(equalToConstant: 132),
                dropButton.heightAnchor.constraint(equalToConstant: 132),
            ])
        } else {
            dropButton.heightAnchor.constraint(equalToConstant: 60).isActive = true
            panel.insertArrangedSubview(dropButton, at: 3)
        }
    }

    private func style(_ b: UIButton, _ title: String, filled: Bool) {
        var c = filled ? UIButton.Configuration.filled() : UIButton.Configuration.gray()
        c.title = title
        c.cornerStyle = .large
        c.titleAlignment = .center
        c.contentInsets = NSDirectionalEdgeInsets(top: 13, leading: 16, bottom: 13, trailing: 16)
        c.baseForegroundColor = .white
        if filled { c.baseBackgroundColor = UIColor(red: 0.43, green: 0.16, blue: 0.85, alpha: 1) }
        c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { a in
            var a = a
            a.font = .systemFont(ofSize: 18, weight: .bold)
            return a
        }
        b.configuration = c
    }

    private func setTitle(_ b: UIButton, _ title: String) {
        if b.configuration?.title != title { b.configuration?.title = title }
    }

    // MARK: Every camera frame

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        aim(from: frame.camera.transform)
        collect(at: frame.timestamp)
        if needsRedraw && frame.timestamp - lastRedraw > 0.25 { redraw(at: frame.timestamp) }
        refresh()
    }

    /// Where the middle of the screen meets the ground.
    private func aim(from camera: simd_float4x4) {
        hit = nil
        let center = CGPoint(x: sceneView.bounds.midX, y: sceneView.bounds.midY)
        guard trackingProblem == nil, center.x > 0 else { reticle.isHidden = true; liveLine.isHidden = true; return }
        // Ground ARKit has already mapped first, then its best guess right there (needed on slopes, gravel and long grass).
        for target in [ARRaycastQuery.Target.existingPlaneGeometry, .estimatedPlane] {
            guard let q = sceneView.raycastQuery(from: center, allowing: target, alignment: .horizontal),
                  let r = sceneView.session.raycast(q).first else { continue }
            hit = Self.position(r.worldTransform)
            break
        }
        guard let p = hit else { reticle.isHidden = true; liveLine.isHidden = true; return }
        reach = simd_distance(Self.position(camera), p)
        reticle.isHidden = false
        reticle.simdPosition = p
        let color: UIColor = reach > maxReach ? .systemYellow : .white
        reticle.childNodes.forEach { $0.geometry?.firstMaterial?.diffuse.contents = color }
        if mode == .drop, let last = current.points.last, let from = positions[last.identifier] {
            Self.stretch(liveLine, from: from, to: p)
        } else {
            liveLine.isHidden = true
        }
    }

    /// A corner is the average of a few frames, so a small hand shake doesn't move it.
    private func collect(at time: TimeInterval) {
        guard let what = collecting else { return }
        if collectStarted == 0 { collectStarted = time }
        if let p = hit, reach <= maxReach { samples.append(p) }
        if samples.count >= samplesPerPoint {
            let mean = samples.reduce(simd_float3(repeating: 0), +) / Float(samples.count)
            let spread = samples.map { simd_distance($0, mean) }.max() ?? 0
            endCollecting()
            if spread > 0.08 { show("The iPad moved. Hold still on the corner and tap again."); return }
            add(mean, as: what)
        } else if time - collectStarted > 1.5 {
            endCollecting()
            show("Couldn't get a steady spot there. Move a little closer and tap again.")
        }
    }

    private func endCollecting() {
        collecting = nil
        samples = []
        collectStarted = 0
    }

    private func add(_ p: simd_float3, as what: Collecting) {
        var t = matrix_identity_float4x4
        t.columns.3 = simd_float4(p, 1)
        let anchor = ARAnchor(name: "ryze-corner", transform: t)
        positions[anchor.identifier] = p
        sceneView.session.add(anchor: anchor)
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        switch what {
        case .corner:
            current.points.append(anchor)
        case .check:
            current.check = anchor
            askAboutCheck()
        }
        needsRedraw = true
    }

    func session(_ session: ARSession, didAdd anchors: [ARAnchor]) { moved(anchors) }
    func session(_ session: ARSession, didUpdate anchors: [ARAnchor]) { moved(anchors) }
    private func moved(_ anchors: [ARAnchor]) {
        for a in anchors where positions[a.identifier] != nil {
            positions[a.identifier] = Self.position(a.transform)
            needsRedraw = true
        }
    }

    // MARK: Tracking

    func session(_ session: ARSession, cameraDidChangeTrackingState camera: ARCamera) {
        switch camera.trackingState {
        case .normal:
            trackingProblem = nil
            wasTracking = true
        case .notAvailable:
            problem("The camera lost its place. Hold still for a moment.")
        case .limited(let why):
            switch why {
            case .initializing: trackingProblem = "Move the iPad slowly side to side so it can find the ground."
            case .excessiveMotion: problem("Slow down a little.")
            case .insufficientFeatures: problem("Too dark or too plain here. Aim where there's more to see on the ground.")
            case .relocalizing: problem("Finding its place again. Go back and aim where you dropped your last corner.")
            @unknown default: problem("Hold still for a moment.")
            }
        }
        refresh()
    }

    private func problem(_ text: String) {
        // Counted once each time it goes from working to not, for the page's accuracy note.
        if wasTracking && !(current.points.isEmpty && shapes.isEmpty) { trackingLosses += 1 }
        wasTracking = false
        trackingProblem = text
        endCollecting()
    }

    /// After a phone call or switching apps, pick up where the rep left off instead of starting a new map.
    func sessionShouldAttemptRelocalization(_ session: ARSession) -> Bool { true }
    func sessionWasInterrupted(_ session: ARSession) { problem("Paused.") }

    func session(_ session: ARSession, didFailWithError error: Error) {
        let alert = UIAlertController(title: "The camera stopped", message: error.localizedDescription, preferredStyle: .alert)
        if !result().isEmpty { alert.addAction(UIAlertAction(title: "Keep what I measured", style: .default) { _ in self.deliver() }) }
        alert.addAction(UIAlertAction(title: "Close", style: .cancel) { _ in self.leave(nil) })
        present(alert, animated: true)
    }

    // MARK: Buttons

    @objc private func kindChanged() {
        current.kind = MeasureKind.allCases[max(0, kindPicker.selectedSegmentIndex)]
        needsRedraw = true
        refresh()
    }

    @objc private func dropTapped() {
        guard collecting == nil, canDrop else { return }
        notice = nil
        collecting = mode == .check ? .check : .corner
        refresh()
    }

    @objc private func undoTapped() {
        endCollecting()
        notice = nil
        if mode == .check {
            mode = .drop
        } else if let last = current.points.popLast() {
            forget(last)
        } else if var last = shapes.popLast() {
            // Nothing in this outline yet: open the last finished one again.
            if let c = last.check { forget(c); last.check = nil }
            current = last
            kindPicker.selectedSegmentIndex = MeasureKind.allCases.firstIndex(of: last.kind) ?? 0
        }
        needsRedraw = true
        refresh()
    }

    @objc private func finishTapped() {
        guard collecting == nil else { return }
        if mode == .check { finishShape(); return } // "Skip check"
        guard current.points.count >= current.kind.minPoints else { return }
        if current.kind.closed { mode = .check; needsRedraw = true; refresh() } else { finishShape() }
    }

    private func finishShape() {
        let done = current
        shapes.append(done)
        mode = .drop
        // The house usually comes right after the yard.
        let next: MeasureKind = done.kind == .yard && !shapes.contains { $0.kind == .house } ? .house : done.kind
        current = MeasureShape(kind: next)
        kindPicker.selectedSegmentIndex = MeasureKind.allCases.firstIndex(of: next) ?? 0
        let size = done.kind.closed ? Self.squareFeet(area(done)) : Self.feet(length(done))
        show("\(done.kind.title) saved: \(size). Pick what's next, or tap Done.", seconds: 6)
        needsRedraw = true
        refresh()
    }

    private func askAboutCheck() {
        guard let first = current.points.first, let check = current.check,
              let a = positions[first.identifier], let b = positions[check.identifier] else { return }
        let off = Self.flatDistance(a, b), around = length(current)
        // Same limit as the page's "measure it again" (closeGrade in src/lib/camera-measure.ts).
        let poor = off > max(0.15, around * 0.015)
        let alert = UIAlertController(
            title: poor ? "Off by \(Self.feet(off))" : "Closed within \(Self.feet(off))",
            message: poor ? "That's a lot for this outline. Check you aimed at the same corner you started from, or measure it again."
                : "The outline came back to where it started.",
            preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Keep it", style: .default) { _ in self.finishShape() })
        alert.addAction(UIAlertAction(title: "Aim at the first corner again", style: .default) { _ in self.forgetCheck() })
        alert.addAction(UIAlertAction(title: "Measure this outline again", style: .destructive) { _ in
            self.forgetCheck()
            self.current.points.forEach { self.forget($0) }
            self.current.points = []
            self.mode = .drop
            self.needsRedraw = true
        })
        present(alert, animated: true)
    }

    private func forgetCheck() {
        if let c = current.check { forget(c) }
        current.check = nil
        needsRedraw = true
    }

    private func forget(_ a: ARAnchor) {
        positions[a.identifier] = nil
        sceneView.session.remove(anchor: a)
    }

    @objc private func doneTapped() {
        guard !current.points.isEmpty else { deliver(); return }
        let enough = current.points.count >= current.kind.minPoints
        let alert = UIAlertController(title: "\(current.kind.title) isn't finished",
                                      message: enough ? "You can keep it without checking the first corner again." : "It doesn't have enough corners to keep.", preferredStyle: .alert)
        if enough { alert.addAction(UIAlertAction(title: "Keep it", style: .default) { _ in self.finishShape(); self.deliver() }) }
        alert.addAction(UIAlertAction(title: "Leave it out", style: .destructive) { _ in
            self.current.points = []
            self.current.check = nil
            self.deliver()
        })
        alert.addAction(UIAlertAction(title: "Go back", style: .cancel))
        present(alert, animated: true)
    }

    @objc private func closeTapped() {
        guard !shapes.isEmpty || !current.points.isEmpty else { leave(nil); return }
        let alert = UIAlertController(title: "Throw away this measurement?", message: "The corners you dropped won't be saved.", preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Throw away", style: .destructive) { _ in self.leave(nil) })
        alert.addAction(UIAlertAction(title: "Keep measuring", style: .cancel))
        present(alert, animated: true)
    }

    private func result() -> JSArray {
        shapes.map { s -> JSObject in
            var o: JSObject = ["type": s.kind.rawValue, "closed": s.kind.closed, "points": coords(s.points) as JSArray]
            if let c = s.check, let p = coords([c]).first { o["check"] = p }
            return o
        }
    }

    private func coords(_ anchors: [ARAnchor]) -> [JSArray] {
        anchors.compactMap { positions[$0.identifier] }.map { p -> JSArray in [Double(p.x), Double(p.y), Double(p.z)] }
    }

    private func deliver() {
        let list = result()
        guard !list.isEmpty else { leave(nil); return }
        leave([
            "shapes": list,
            "at": ISO8601DateFormatter().string(from: Date()),
            "lidar": ARWorldTrackingConfiguration.supportsSceneReconstruction(.mesh),
            "trackingLosses": trackingLosses,
        ])
    }

    private func leave(_ out: JSObject?) {
        let finish = onFinish
        onFinish = nil
        dismiss(animated: true) { finish?(out) }
    }

    // MARK: What the rep sees

    private var canDrop: Bool { trackingProblem == nil && hit != nil && reach <= maxReach }

    private func show(_ text: String, seconds: TimeInterval = 3.5) {
        notice = (text, Date().addingTimeInterval(seconds))
    }

    private func refresh() {
        let n = current.points.count, k = current.kind
        var text: String
        if let t = trackingProblem { text = t }
        else if collecting != nil { text = "Hold still…" }
        else if let m = notice, m.until > Date() { text = m.text }
        else if hit == nil { text = "Aim at the ground." }
        else if reach > maxReach { text = "Walk closer. You're \(Self.feet(reach)) away; get within 12 ft of the corner." }
        else if mode == .check { text = "Walk back to your first corner. Aim at the real corner on the ground and tap Check corner." }
        else if n == 0 { text = k == .house ? "Aim where the house corner meets the ground, then tap Drop corner." : "Aim at the first \(k == .wall ? "end" : "corner") on the ground, then tap Drop corner." }
        else if n < k.minPoints { text = "Go to the next corner. Keep the camera on the ground as you walk." }
        else { text = k.closed ? "Keep going around. After the last corner, tap Finish outline." : "Keep going, or tap Finish line at the end." }
        if hint.text != text { hint.text = text }

        var big = "", small = ""
        let live: simd_float3? = mode == .drop ? hit : nil
        if let last = current.points.last.flatMap({ positions[$0.identifier] }), let p = live { big = Self.feet(Self.flatDistance(last, p)) }
        else if n > 1 { big = k.closed ? Self.squareFeet(area(current)) : Self.feet(length(current)) }
        else { big = k.title }
        let corners = "\(n) \(n == 1 ? "corner" : "corners")"
        if k.closed, n + (live == nil ? 0 : 1) >= 3 { small = "\(corners) · \(Self.squareFeet(area(current, plus: live)))" }
        else if n > 1 { small = "\(corners) · \(Self.feet(length(current)))" }
        else { small = n == 0 ? (shapes.isEmpty ? "No corners yet" : "\(shapes.count) saved") : corners }
        if bigNumber.text != big { bigNumber.text = big }
        if smallNumber.text != small { smallNumber.text = small }

        setTitle(dropButton, mode == .check ? "Check corner" : "Drop corner")
        setTitle(finishButton, mode == .check ? "Skip check" : k.closed ? "Finish outline" : "Finish line")
        set(dropButton, canDrop && collecting == nil)
        set(undoButton, n > 0 || !shapes.isEmpty)
        set(finishButton, collecting == nil && (mode == .check || n >= k.minPoints))
        set(doneButton, collecting == nil && (!shapes.isEmpty || n > 0))
        if kindPicker.isEnabled != (mode == .drop) { kindPicker.isEnabled = mode == .drop }
    }

    private func set(_ b: UIButton, _ on: Bool) { if b.isEnabled != on { b.isEnabled = on } }

    private func redraw(at time: TimeInterval) {
        needsRedraw = false
        lastRedraw = time
        drawn.childNodes.forEach { $0.removeFromParentNode() }
        for s in shapes { draw(s, closed: s.kind.closed, hideFirst: false) }
        // While checking, the first dot is hidden so the rep aims at the real corner and not at the dot.
        draw(current, closed: mode == .check, hideFirst: mode == .check)
    }

    private func draw(_ s: MeasureShape, closed: Bool, hideFirst: Bool) {
        let pts = s.points.compactMap { positions[$0.identifier] }
        for (i, p) in pts.enumerated() where !(hideFirst && i == 0) {
            let ball = SCNSphere(radius: 0.035)
            ball.materials = [Self.flat(s.kind.color)]
            let n = SCNNode(geometry: ball)
            n.simdPosition = p
            drawn.addChildNode(n)
        }
        guard pts.count > 1 else { return }
        for i in 0..<(closed ? pts.count : pts.count - 1) {
            let j = (i + 1) % pts.count
            // Its two lines would point straight at the hidden first corner, so they wait too.
            if hideFirst && (i == 0 || j == 0) { continue }
            let line = SCNCylinder(radius: 0.012, height: 1)
            line.materials = [Self.flat(s.kind.color)]
            let n = SCNNode(geometry: line)
            Self.stretch(n, from: pts[i], to: pts[j])
            drawn.addChildNode(n)
            drawn.addChildNode(Self.label(Self.feet(Self.flatDistance(pts[i], pts[j])), at: (pts[i] + pts[j]) / 2))
        }
    }

    // MARK: Math (seen from straight above, the way a drawing is)

    private func area(_ s: MeasureShape, plus extra: simd_float3? = nil) -> Float {
        var p = s.points.compactMap { positions[$0.identifier] }
        if let e = extra { p.append(e) }
        guard p.count > 2, let o = p.first else { return 0 }
        var t: Float = 0
        for i in 0..<p.count {
            let a = p[i] - o, b = p[(i + 1) % p.count] - o
            t += a.x * b.z - b.x * a.z
        }
        return abs(t) / 2
    }

    private func length(_ s: MeasureShape) -> Float {
        let p = s.points.compactMap { positions[$0.identifier] }
        var t: Float = 0
        for i in 1..<max(p.count, 1) { t += Self.flatDistance(p[i - 1], p[i]) }
        if s.kind.closed, p.count > 2 { t += Self.flatDistance(p[p.count - 1], p[0]) }
        return t
    }

    private static func flatDistance(_ a: simd_float3, _ b: simd_float3) -> Float { hypotf(a.x - b.x, a.z - b.z) }
    private static func position(_ m: simd_float4x4) -> simd_float3 { simd_float3(m.columns.3.x, m.columns.3.y, m.columns.3.z) }

    private static func feet(_ meters: Float) -> String {
        let inches = Int((meters * 39.37008).rounded())
        if inches < 12 { return "\(inches) in" }
        return inches % 12 == 0 ? "\(inches / 12)' " + "0\"" : "\(inches / 12)' \(inches % 12)\""
    }

    private static let grouped: NumberFormatter = { let f = NumberFormatter(); f.numberStyle = .decimal; f.maximumFractionDigits = 0; return f }()
    private static func squareFeet(_ m2: Float) -> String {
        (grouped.string(from: NSNumber(value: m2 * 10.76391)) ?? "0") + " sq ft"
    }

    private static func flat(_ color: UIColor) -> SCNMaterial {
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.diffuse.contents = color
        return m
    }

    /// Lays a 1 m cylinder between two points.
    private static func stretch(_ n: SCNNode, from a: simd_float3, to b: simd_float3) {
        let d = b - a, len = simd_length(d)
        guard len > 0.01 else { n.isHidden = true; return }
        n.isHidden = false
        n.simdPosition = (a + b) / 2
        n.simdOrientation = simd_quatf(from: simd_float3(0, 1, 0), to: d / len)
        n.simdScale = simd_float3(1, len, 1)
    }

    private static func label(_ text: String, at p: simd_float3) -> SCNNode {
        let t = SCNText(string: text, extrusionDepth: 0)
        t.font = .systemFont(ofSize: 10, weight: .bold)
        t.flatness = 0.3
        t.materials = [flat(.white)]
        let n = SCNNode(geometry: t)
        let (lo, hi) = t.boundingBox
        n.pivot = SCNMatrix4MakeTranslation((lo.x + hi.x) / 2, lo.y, 0)
        n.simdScale = simd_float3(repeating: 0.012)
        n.simdPosition = p + simd_float3(0, 0.08, 0)
        n.constraints = [SCNBillboardConstraint()]
        return n
    }
}

/// A label with room around its words.
private final class InsetLabel: UILabel {
    private let pad = UIEdgeInsets(top: 10, left: 16, bottom: 10, right: 16)
    override func drawText(in rect: CGRect) { super.drawText(in: rect.inset(by: pad)) }
    override func textRect(forBounds bounds: CGRect, limitedToNumberOfLines n: Int) -> CGRect {
        let r = super.textRect(forBounds: bounds.inset(by: pad), limitedToNumberOfLines: n)
        return CGRect(x: r.minX - pad.left, y: r.minY - pad.top, width: r.width + pad.left + pad.right, height: r.height + pad.top + pad.bottom)
    }
}
