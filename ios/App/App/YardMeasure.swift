import ARKit
import AVFoundation
import Capacitor
import SceneKit
import UIKit

/// "Measure with the camera" on site drawings (src/lib/camera-measure.ts, David 2026-12-26): the rep walks the yard with the
/// iPad, aims at each corner and drops a point, one line around the yard and house. It aims at walls unless the rep switches
/// to Ground (David 2026-12-27: most of what gets measured is walls and houses). How high up the wall doesn't matter, only
/// the spot seen from above counts. Pools, planters and other curves are traced: the rep picks where the curve starts, then
/// points drop by themselves while they sweep the aim along the edge. The points go back to the page in meters.
///
/// It uses ordinary ARKit tracking, so it works on iPad Airs (no LiDAR) as well as iPad Pros. Nothing is corrected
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

/// A spot on a wall or on the ground. It's an ARKit anchor, so when ARKit corrects its map of the yard the spot moves with it.
private struct MeasurePoint {
    var anchor: ARAnchor
    /// Dropped by Trace curve on the way along an edge, not a corner.
    var curve = false
}

private struct MeasureShape {
    var points: [MeasurePoint] = []
    /// The first corner measured again after walking all the way round.
    var check: ARAnchor?
    /// Two points are just a line; anything more goes all the way round.
    var closed: Bool { points.count > 2 }
    /// Nobody can find the exact spot they started on a smooth curve, so only a real corner can be checked.
    var startsOnCorner: Bool { points.count > 2 && !points[1].curve }
}

final class YardMeasureViewController: UIViewController, ARSessionDelegate {
    var onFinish: ((JSObject?) -> Void)?

    private enum Mode { case drop, check }
    private enum Collecting { case corner, check, traceStart }
    private enum Surface: Int { case walls, ground }

    /// Aiming from further away than this makes the corner a guess. Shorter on the ground, where the angle gets too flat.
    private var maxReach: Float { surface == .walls ? 4.6 : 3.7 } // about 15 ft and 12 ft
    private let samplesPerPoint = 12
    /// Trace curve drops a point about every foot.
    private let traceStep: Float = 0.3

    private let sceneView = ARSCNView()
    private let coaching = ARCoachingOverlayView()
    private let drawn = SCNNode()
    private let reticle = SCNNode()
    private let liveLine = SCNNode()

    private let hint = InsetLabel()
    private let bigNumber = UILabel()
    private let smallNumber = UILabel()
    private let surfaceSwitch = UISegmentedControl(items: ["Walls", "Ground"])
    private let dropButton = UIButton(type: .system)
    private let undoButton = UIButton(type: .system)
    private let traceButton = UIButton(type: .system)
    private let finishButton = UIButton(type: .system)
    private let doneButton = UIButton(type: .system)
    private let closeButton = UIButton(type: .system)

    private var shapes: [MeasureShape] = []
    private var current = MeasureShape()
    private var positions: [UUID: simd_float3] = [:]
    private var mode: Mode = .drop
    private var surface: Surface = .walls

    private var hit: simd_float3?
    private var reach: Float = 0
    /// Looking along a wall instead of at it: a tiny hand shake then slides the spot a long way.
    private var glancing = false
    private var trackingProblem: String? = "Starting the camera…"
    private var trackingLosses = 0
    private var wasTracking = false
    private var collecting: Collecting?
    private var samples: [simd_float3] = []
    private var collectStarted: TimeInterval = 0
    /// Trace curve was tapped and the rep is still picking where the curve starts.
    private var traceArmed = false
    private var tracing = false
    private var recent: [simd_float3] = []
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
        coaching.goal = .tracking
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
        config.planeDetection = [.horizontal, .vertical]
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

        surfaceSwitch.selectedSegmentIndex = surface.rawValue
        surfaceSwitch.selectedSegmentTintColor = Self.violet
        for state in [UIControl.State.normal, .selected] {
            surfaceSwitch.setTitleTextAttributes([.font: UIFont.systemFont(ofSize: 18, weight: .bold), .foregroundColor: UIColor.white], for: state)
        }
        surfaceSwitch.heightAnchor.constraint(equalToConstant: 48).isActive = true
        surfaceSwitch.addTarget(self, action: #selector(surfaceChanged), for: .valueChanged)

        style(dropButton, "Drop corner", filled: true)
        style(undoButton, "Undo", filled: false)
        style(traceButton, "Trace curve", filled: false)
        style(finishButton, "Finish line", filled: false)
        style(doneButton, "Done", filled: true)
        style(closeButton, "Close", filled: false)
        dropButton.addTarget(self, action: #selector(dropTapped), for: .touchUpInside)
        undoButton.addTarget(self, action: #selector(undoTapped), for: .touchUpInside)
        traceButton.addTarget(self, action: #selector(traceTapped), for: .touchUpInside)
        finishButton.addTarget(self, action: #selector(finishTapped), for: .touchUpInside)
        doneButton.addTarget(self, action: #selector(doneTapped), for: .touchUpInside)
        closeButton.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)

        let actions = UIStackView(arrangedSubviews: [undoButton, traceButton, finishButton])
        actions.spacing = 10
        actions.distribution = .fillEqually
        let panel = UIStackView(arrangedSubviews: [surfaceSwitch, bigNumber, smallNumber, actions])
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
        if filled { c.baseBackgroundColor = Self.violet }
        c.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { a in
            var a = a
            a.font = .systemFont(ofSize: 18, weight: .bold)
            return a
        }
        b.configuration = c
    }

    private static let violet = UIColor(red: 0.43, green: 0.16, blue: 0.85, alpha: 1)

    private func setTitle(_ b: UIButton, _ title: String) {
        if b.configuration?.title != title { b.configuration?.title = title }
    }

    // MARK: Every camera frame

    func session(_ session: ARSession, didUpdate frame: ARFrame) {
        aim(from: frame.camera.transform)
        collect(at: frame.timestamp)
        trace()
        if needsRedraw && frame.timestamp - lastRedraw > 0.25 { redraw(at: frame.timestamp) }
        refresh()
    }

    /// Where the middle of the screen meets the wall or the ground.
    private func aim(from camera: simd_float4x4) {
        hit = nil
        glancing = false
        let center = CGPoint(x: sceneView.bounds.midX, y: sceneView.bounds.midY)
        guard trackingProblem == nil, center.x > 0, let r = cast(from: center) else { reticle.isHidden = true; liveLine.isHidden = true; return }
        let p = Self.position(r.worldTransform), eye = Self.position(camera)
        hit = p
        reach = simd_distance(eye, p)
        if surface == .walls, reach > 0.01 {
            // The y axis of a surface points straight out of it.
            let y = r.worldTransform.columns.1
            glancing = abs(simd_dot((p - eye) / reach, simd_normalize(simd_float3(y.x, y.y, y.z)))) < 0.2
        }
        reticle.isHidden = false
        reticle.simdPosition = p
        reticle.simdOrientation = simd_quatf(r.worldTransform)
        let color: UIColor = reach > maxReach || glancing ? .systemYellow : .white
        reticle.childNodes.forEach { $0.geometry?.firstMaterial?.diffuse.contents = color }
        if mode == .drop, let last = current.points.last, let from = positions[last.anchor.identifier] {
            Self.stretch(liveLine, from: from, to: p)
        } else {
            liveLine.isHidden = true
        }
    }

    /// Surfaces ARKit has already mapped first, then its best guess right there (needed on slopes, gravel and long grass).
    private func cast(from center: CGPoint) -> ARRaycastResult? {
        let alignment: ARRaycastQuery.TargetAlignment = surface == .walls ? .vertical : .horizontal
        for target in [ARRaycastQuery.Target.existingPlaneGeometry, .estimatedPlane] {
            if let q = sceneView.raycastQuery(from: center, allowing: target, alignment: alignment), let r = sceneView.session.raycast(q).first { return r }
        }
        // The mapped part of a plain painted wall often stops short of its corner, so it may run on a little.
        guard surface == .walls, let q = sceneView.raycastQuery(from: center, allowing: .existingPlaneInfinite, alignment: .vertical) else { return nil }
        return sceneView.session.raycast(q).first { r in
            guard let wall = r.anchor as? ARPlaneAnchor else { return false }
            return Self.outside(wall, Self.position(r.worldTransform)) < 0.3
        }
    }

    /// How far past the mapped part of a wall a spot is, in meters.
    private static func outside(_ wall: ARPlaneAnchor, _ p: simd_float3) -> Float {
        let q = wall.transform.inverse * simd_float4(p, 1)
        var d = simd_float3(q.x, q.y, q.z) - wall.center
        var half = simd_float2(wall.extent.x, wall.extent.z) / 2
        if #available(iOS 16.0, *) {
            let e = wall.planeExtent
            d = simd_quatf(angle: -e.rotationOnYAxis, axis: simd_float3(0, 1, 0)).act(d)
            half = simd_float2(e.width, e.height) / 2
        }
        return max(abs(d.x) - half.x, abs(d.z) - half.y, 0)
    }

    /// A corner is the average of a few frames, so a small hand shake doesn't move it.
    private func collect(at time: TimeInterval) {
        guard let what = collecting else { return }
        if collectStarted == 0 { collectStarted = time }
        if let p = hit, reach <= maxReach, !glancing { samples.append(p) }
        if samples.count >= samplesPerPoint {
            let mean = samples.reduce(simd_float3(repeating: 0), +) / Float(samples.count)
            let spread = samples.map { Self.flatDistance($0, mean) }.max() ?? 0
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

    private func pin(_ p: simd_float3) -> ARAnchor {
        var t = matrix_identity_float4x4
        t.columns.3 = simd_float4(p, 1)
        let anchor = ARAnchor(name: "ryze-corner", transform: t)
        positions[anchor.identifier] = p
        sceneView.session.add(anchor: anchor)
        needsRedraw = true
        return anchor
    }

    /// Trace curve: drops points along the edge as the rep sweeps the aim along it.
    private func trace() {
        guard tracing else { return }
        guard let p = hit, reach <= maxReach, !glancing else { recent = []; return }
        recent.append(p)
        if recent.count > 4 { recent.removeFirst() }
        guard recent.count == 4 else { return }
        let mean = recent.reduce(simd_float3(repeating: 0), +) / 4
        // A sudden jump is the aim catching something behind the edge, not the edge.
        guard recent.allSatisfy({ simd_distance($0, mean) < 0.12 }) else { return }
        guard let last = current.points.last.flatMap({ positions[$0.anchor.identifier] }) else { return }
        if current.points.count > 7, let first = current.points.first.flatMap({ positions[$0.anchor.identifier] }), Self.flatDistance(first, mean) < traceStep {
            endTrace()
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            show("Back where you started. Tap Finish line.", seconds: 6)
            return
        }
        if Self.flatDistance(last, mean) >= traceStep {
            current.points.append(MeasurePoint(anchor: pin(mean), curve: true))
            UISelectionFeedbackGenerator().selectionChanged()
        }
    }

    private func startTrace() {
        traceArmed = false
        tracing = true
        recent = []
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    }

    /// The last point traced is where the curve ends, so it's a corner.
    private func endTrace() {
        traceArmed = false
        guard tracing else { return }
        tracing = false
        recent = []
        if let i = current.points.indices.last { current.points[i].curve = false }
        needsRedraw = true
    }

    private func add(_ p: simd_float3, as what: Collecting) {
        if what == .traceStart, let last = current.points.last.flatMap({ positions[$0.anchor.identifier] }), Self.flatDistance(last, p) < 0.3 {
            startTrace() // The curve carries on from the last corner.
            return
        }
        let anchor = pin(p)
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        switch what {
        case .corner:
            // Dropping a corner back on the first one closes the line and checks it in one go.
            if current.startsOnCorner, let first = current.points.first.flatMap({ positions[$0.anchor.identifier] }), Self.flatDistance(first, p) < 0.3 {
                current.check = anchor
                askAboutCheck()
            } else {
                current.points.append(MeasurePoint(anchor: anchor))
            }
        case .traceStart:
            current.points.append(MeasurePoint(anchor: anchor))
            startTrace()
        case .check:
            current.check = anchor
            askAboutCheck()
        }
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
            case .initializing: trackingProblem = "Move the iPad slowly side to side so it can find its place."
            case .excessiveMotion: problem("Slow down a little.")
            case .insufficientFeatures: problem("Too dark or too plain here. Aim where there's more to see.")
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
        recent = []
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

    @objc private func traceTapped() {
        guard collecting == nil, mode == .drop else { return }
        notice = nil
        if tracing || traceArmed { endTrace() } else { traceArmed = true }
        refresh()
    }

    @objc private func surfaceChanged() {
        surface = Surface(rawValue: surfaceSwitch.selectedSegmentIndex) ?? .walls
        endCollecting()
        recent = []
        notice = nil
        refresh()
    }

    @objc private func dropTapped() {
        if tracing { traceTapped(); return } // "Stop curve"
        guard collecting == nil, canDrop else { return }
        notice = nil
        collecting = mode == .check ? .check : traceArmed ? .traceStart : .corner
        refresh()
    }

    @objc private func undoTapped() {
        endCollecting()
        notice = nil
        if traceArmed { endTrace(); refresh(); return } // Nothing traced yet, so there's only the tool to put away.
        endTrace()
        if mode == .check {
            mode = .drop
        } else if let last = current.points.popLast() {
            forget(last.anchor)
            // A traced curve goes in one tap, back to the corner it started from.
            while let p = current.points.last, p.curve { current.points.removeLast(); forget(p.anchor) }
        } else if var last = shapes.popLast() {
            // Nothing in this outline yet: open the last finished one again.
            if let c = last.check { forget(c); last.check = nil }
            current = last
        }
        needsRedraw = true
        refresh()
    }

    @objc private func finishTapped() {
        guard collecting == nil else { return }
        if mode == .check { finishShape(); return } // "Skip check"
        endTrace()
        guard current.points.count > 1 else { return }
        // Only the big line is worth walking back for; a pool or planter is too small to drift.
        if shapes.isEmpty && current.startsOnCorner && current.check == nil { mode = .check; needsRedraw = true; refresh() } else { finishShape() }
    }

    private func finishShape() {
        let done = current
        shapes.append(done)
        mode = .drop
        current = MeasureShape()
        let size = done.closed ? Self.squareFeet(area(done)) : Self.feet(length(done))
        show("Saved: \(size). Tap Done, or go around a pool or planter the same way.", seconds: 8)
        needsRedraw = true
        refresh()
    }

    private func askAboutCheck() {
        guard let first = current.points.first, let check = current.check,
              let a = positions[first.anchor.identifier], let b = positions[check.identifier] else { return }
        let off = Self.flatDistance(a, b), around = length(current)
        // Same limit as the page's "measure it again" (closeGrade in src/lib/camera-measure.ts).
        let poor = off > max(0.15, around * 0.015)
        let alert = UIAlertController(
            title: poor ? "Off by \(Self.feet(off))" : "Closed within \(Self.feet(off))",
            message: poor ? "That's a lot for this line. Check you aimed at the same corner you started from, or measure it again."
                : "The line came back to where it started.",
            preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Keep it", style: .default) { _ in self.finishShape() })
        alert.addAction(UIAlertAction(title: "Aim at the first corner again", style: .default) { _ in
            self.forgetCheck()
            self.mode = .check
        })
        alert.addAction(UIAlertAction(title: "Measure this line again", style: .destructive) { _ in
            self.forgetCheck()
            self.current.points.forEach { self.forget($0.anchor) }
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
        endTrace()
        guard !current.points.isEmpty else { deliver(); return }
        let enough = current.points.count > 1
        let alert = UIAlertController(title: "This line isn't finished",
                                      message: enough ? "You can keep it as it is." : "It only has one corner.", preferredStyle: .alert)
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
            var o: JSObject = [
                "points": coords(s.points.map { $0.anchor }) as JSArray,
                "curve": s.points.indices.filter { s.points[$0].curve } as JSArray,
            ]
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

    private var canDrop: Bool { trackingProblem == nil && hit != nil && reach <= maxReach && !glancing }

    private func show(_ text: String, seconds: TimeInterval = 3.5) {
        notice = (text, Date().addingTimeInterval(seconds))
    }

    private func refresh() {
        let n = current.points.count, walls = surface == .walls
        var text: String
        if let t = trackingProblem { text = t }
        else if collecting != nil { text = "Hold still…" }
        else if let m = notice, m.until > Date() { text = m.text }
        else if hit == nil { text = walls ? "Aim at a wall. If it's a plain wall, step back so more of it shows." : "Aim at the ground." }
        else if reach > maxReach { text = "Walk closer. You're \(Self.feet(reach)) away; get within \(walls ? 15 : 12) ft." }
        else if glancing { text = "You're looking along the wall. Step out and face it more." }
        else if tracing { text = "Keep the circle on the edge and walk along it. Points drop by themselves. Tap Stop curve at the end." }
        else if traceArmed { text = "Aim where the curve starts and tap Start here." + (walls ? " For a pool or planter, switch to Ground first." : "") }
        else if mode == .check { text = "Walk back to your first corner. Aim at the real corner and tap Check corner." }
        else if n == 0 && !shapes.isEmpty { text = "Going around a pool or planter? Switch to Ground and tap Trace curve. If not, tap Done." }
        else if n == 0 { text = walls ? "Aim at any corner of the house or yard wall, at any height. Tap Drop corner." : "Aim at any corner on the ground. Tap Drop corner." }
        else if n < 3 { text = "Go to the next corner. Keep the camera on the \(walls ? "walls" : "ground") as you walk." }
        else { text = "Keep going along the walls and the house. After the last corner, tap Finish line." }
        if hint.text != text { hint.text = text }

        var big = "", small = ""
        let live: simd_float3? = mode == .drop ? hit : nil
        if !tracing, let last = current.points.last.flatMap({ positions[$0.anchor.identifier] }), let p = live { big = Self.feet(Self.flatDistance(last, p)) }
        else if n > 1 { big = current.closed ? Self.squareFeet(area(current)) : Self.feet(length(current)) }
        else { big = tracing ? "Tracing" : "Ready" }
        let corners = "\(n) \(n == 1 ? "point" : "points")"
        if n + (live == nil ? 0 : 1) >= 3 { small = "\(corners) · \(Self.squareFeet(area(current, plus: live)))" }
        else if n > 1 { small = "\(corners) · \(Self.feet(length(current)))" }
        else { small = n == 0 ? (shapes.isEmpty ? "No points yet" : "\(shapes.count) saved") : corners }
        if bigNumber.text != big { bigNumber.text = big }
        if smallNumber.text != small { smallNumber.text = small }

        setTitle(dropButton, mode == .check ? "Check corner" : tracing ? "Stop curve" : traceArmed ? "Start here" : "Drop corner")
        setTitle(finishButton, mode == .check ? "Skip check" : "Finish line")
        setTitle(traceButton, tracing ? "Stop curve" : traceArmed ? "Cancel trace" : "Trace curve")
        set(dropButton, tracing || (canDrop && collecting == nil))
        set(traceButton, collecting == nil && mode == .drop)
        set(undoButton, traceArmed || n > 0 || !shapes.isEmpty)
        set(finishButton, collecting == nil && (mode == .check || n > 1))
        set(doneButton, collecting == nil && (!shapes.isEmpty || n > 0))
    }

    private func set(_ b: UIButton, _ on: Bool) { if b.isEnabled != on { b.isEnabled = on } }

    private func redraw(at time: TimeInterval) {
        needsRedraw = false
        lastRedraw = time
        drawn.childNodes.forEach { $0.removeFromParentNode() }
        for s in shapes { draw(s, color: .systemTeal, closed: s.closed, hideFirst: false) }
        // While checking, the first dot is hidden so the rep aims at the real corner and not at the dot.
        draw(current, color: .systemGreen, closed: mode == .check, hideFirst: mode == .check)
    }

    private func draw(_ s: MeasureShape, color: UIColor, closed: Bool, hideFirst: Bool) {
        let pts = s.points.compactMap { positions[$0.anchor.identifier] }
        guard pts.count == s.points.count else { return }
        for (i, p) in pts.enumerated() where !(hideFirst && i == 0) {
            let ball = SCNSphere(radius: s.points[i].curve ? 0.018 : 0.035)
            ball.materials = [Self.flat(color)]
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
            line.materials = [Self.flat(color)]
            let n = SCNNode(geometry: line)
            Self.stretch(n, from: pts[i], to: pts[j])
            drawn.addChildNode(n)
            if s.points[i].curve || s.points[j].curve { continue }
            drawn.addChildNode(Self.label(Self.feet(Self.flatDistance(pts[i], pts[j])), at: (pts[i] + pts[j]) / 2))
        }
    }

    // MARK: Math (seen from straight above, the way a drawing is)

    private func area(_ s: MeasureShape, plus extra: simd_float3? = nil) -> Float {
        var p = s.points.compactMap { positions[$0.anchor.identifier] }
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
        let p = s.points.compactMap { positions[$0.anchor.identifier] }
        var t: Float = 0
        for i in 1..<max(p.count, 1) { t += Self.flatDistance(p[i - 1], p[i]) }
        if p.count > 2 { t += Self.flatDistance(p[p.count - 1], p[0]) }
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
