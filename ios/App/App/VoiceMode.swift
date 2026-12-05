import Foundation
import AVFoundation
import Speech
import Capacitor

/// AXIS voice mode in the app (src/components/voice-mode.tsx): a live, hands-free conversation.
/// The microphone stays open the whole time and AXIS's voice plays through the same audio engine, with Apple's
/// voice processing (echo cancellation, like a FaceTime call). That way AXIS doesn't hear itself, and you can
/// talk over it to interrupt.
/// Events: "partial" { text } while you talk, "utterance" { text } after you pause, "level" { mic, out } about
/// 15 times a second (0...1, for the orb), "ended" { reason } if the phone stops the conversation (a call, etc.).
@objc(VoiceModePlugin)
public class VoiceModePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "VoiceModePlugin"
    public let jsName = "VoiceMode"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setMuted", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopPlaying", returnType: CAPPluginReturnPromise),
    ]

    private var engine = AVAudioEngine()
    private var player = AVAudioPlayerNode()
    /// AXIS's voice is converted to this before playing (Google sends 24 kHz mono MP3).
    private let playFormat = AVAudioFormat(standardFormatWithSampleRate: 24000, channels: 1)!
    private var recognizer: SFSpeechRecognizer?
    /// Read from the audio thread too, so always through `lock`.
    private var _request: SFSpeechAudioBufferRecognitionRequest?
    private let lock = NSLock()
    private var request: SFSpeechAudioBufferRecognitionRequest? {
        get { lock.lock(); defer { lock.unlock() }; return _request }
        set { lock.lock(); _request = newValue; lock.unlock() }
    }
    private var task: SFSpeechRecognitionTask?
    private var heard = ""
    private var running = false
    private var muted = false
    private var pauseSeconds: TimeInterval = 1.2
    private var silenceTimer: Timer?
    private var restartTimer: Timer?
    private var micLevel: Float = 0
    private var outLevel: Float = 0
    private var levelTimer: Timer?
    /// Clips waiting to finish playing, so stopPlaying can answer each one.
    private var playing: [String: CAPPluginCall] = [:]
    private var observers: [NSObjectProtocol] = []

    @objc func start(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en-US"
        pauseSeconds = max(0.6, min(3, call.getDouble("pauseSeconds") ?? 1.2))
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else { call.reject("Speech recognition is turned off for RyzeOS.", "denied"); return }
            self.askMicrophone { allowed in
                guard allowed else { call.reject("The microphone is turned off for RyzeOS.", "denied"); return }
                DispatchQueue.main.async {
                    do {
                        try self.begin(lang: lang)
                        call.resolve()
                    } catch {
                        self.tearDown()
                        call.reject("Couldn't start voice mode: \(error.localizedDescription)", "failed")
                    }
                }
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.tearDown(); call.resolve() }
    }

    /// Muted: the microphone is ignored (nothing is heard or sent), but AXIS can still talk.
    @objc func setMuted(_ call: CAPPluginCall) {
        let value = call.getBool("muted") ?? false
        DispatchQueue.main.async {
            self.muted = value
            if value { self.restartRecognition() }
            call.resolve()
        }
    }

    /// Plays one MP3 clip (base64). Resolves when it finishes, or with interrupted: true when stopPlaying cuts it off.
    @objc func play(_ call: CAPPluginCall) {
        guard let b64 = call.getString("data"), let data = Data(base64Encoded: b64) else { call.reject("No audio."); return }
        let id = UUID().uuidString
        DispatchQueue.main.async {
            guard self.running else { call.reject("Voice mode isn't running."); return }
            do {
                let buffer = try self.decode(data)
                guard self.engine.isRunning, self.player.engine != nil else { call.reject("The audio isn't ready."); return }
                self.playing[id] = call
                self.player.scheduleBuffer(buffer, completionCallbackType: .dataPlayedBack) { [weak self] _ in
                    DispatchQueue.main.async { self?.finishClip(id, interrupted: false) }
                }
                if !self.player.isPlaying { self.player.play() }
            } catch {
                call.reject("Couldn't play the voice: \(error.localizedDescription)")
            }
        }
    }

    @objc func stopPlaying(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let ids = Array(self.playing.keys)
            self.stopPlayer()
            ids.forEach { self.finishClip($0, interrupted: true) }
            call.resolve()
        }
    }

    // MARK: - Setup

    private func askMicrophone(_ done: @escaping (Bool) -> Void) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission { done($0) }
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission { done($0) }
        }
    }

    private func begin(lang: String) throws {
        if running { tearDown() }
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: lang)) ?? SFSpeechRecognizer(), rec.isAvailable else {
            throw NSError(domain: "VoiceMode", code: 1, userInfo: [NSLocalizedDescriptionKey: "speech recognition isn't available right now"])
        }
        recognizer = rec
        muted = false
        useVoiceProcessing = true
        configChanges = []
        lastError = ""

        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
        try session.setActive(true, options: [])
        try startEngine()
        running = true
        startRecognition()

        levelTimer = Timer.scheduledTimer(withTimeInterval: 1.0 / 15.0, repeats: true) { [weak self] _ in
            guard let self = self, self.running else { return }
            self.notifyListeners("level", data: ["mic": self.muted ? 0 : self.micLevel, "out": self.player.engine != nil && self.player.isPlaying ? self.outLevel : 0])
        }
        let center = NotificationCenter.default
        // Something else took the audio for a moment (a call, Siri, another app, the page's own sound): when it's
        // over, pick up again. Only give up if the audio can't be started again.
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: .main) { [weak self] note in
            guard let self = self, self.running, let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                  let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
            if type == .began { self.cutPlayback(); return }
            if !self.recover() { self.endConversation("interrupted: \(self.lastError)") }
        })
        // AirPods in or out, or iOS re-routing audio: the engine may stop. Wait a moment for things to settle,
        // then start it again (turning on echo cancellation itself can post this right after starting).
        observers.append(center.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] _ in
            guard let self = self, self.running else { return }
            // Endless re-routing with echo cancellation on (seen on TestFlight 1.4): turn it off and carry on.
            let now = Date()
            self.configChanges = self.configChanges.filter { now.timeIntervalSince($0) < 5 } + [now]
            if self.configChanges.count >= 3 && self.useVoiceProcessing { self.useVoiceProcessing = false; self.configChanges = [] }
            self.recoverTimer?.invalidate()
            self.recoverTimer = Timer.scheduledTimer(withTimeInterval: 0.4, repeats: false) { [weak self] _ in
                guard let self = self, self.running, !self.engine.isRunning else { return }
                if !self.recover() { self.endConversation("audio: \(self.lastError)") }
            }
        })
    }
    private var recoverTimer: Timer?
    /// Echo cancellation. If the phone won't run the audio with it, voice mode keeps going without it
    /// (then the mic is ignored while AXIS talks, and you tap the orb to interrupt).
    private var useVoiceProcessing = true
    private var lastError = ""
    private var configChanges: [Date] = []

    private func cutPlayback() {
        let ids = Array(playing.keys)
        stopPlayer()
        ids.forEach { finishClip($0, interrupted: true) }
    }

    /// Gets the mic and voice going again after an interruption or route change. False if it can't.
    private func recover() -> Bool {
        guard running else { return false }
        cutPlayback()
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playAndRecord, mode: .voiceChat, options: [.defaultToSpeaker, .allowBluetooth])
        try? session.setActive(true, options: [])
        if engine.isRunning && (useVoiceProcessing || !engine.inputNode.isVoiceProcessingEnabled) { return true }
        if useVoiceProcessing || !engine.inputNode.isVoiceProcessingEnabled {
            do { try engine.start(); restartRecognition(); return true } catch { lastError = error.localizedDescription }
        }
        do { try startEngine(); restartRecognition(); return true } catch { lastError = error.localizedDescription; return false }
    }

    private func startEngine() throws {
        releaseEngine()
        // A fresh engine and player each time (AirPods in/out etc.). Taps can only be touched on attached nodes,
        // or AVFoundation throws an exception that crashes the app (1.4 TestFlight crash, 2026-12-05).
        engine = AVAudioEngine()
        player = AVAudioPlayerNode()

        let input = engine.inputNode
        // Echo cancellation: AXIS's voice (played below through this same engine) is removed from what the mic hears.
        if useVoiceProcessing {
            do { try input.setVoiceProcessingEnabled(true) } catch { useVoiceProcessing = false; lastError = "echo cancellation: \(error.localizedDescription)" }
        }
        if useVoiceProcessing, #available(iOS 17.0, *) {
            input.voiceProcessingOtherAudioDuckingConfiguration = AVAudioVoiceProcessingOtherAudioDuckingConfiguration(enableAdvancedDucking: false, duckingLevel: .min)
        }
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: playFormat)
        player.volume = 1

        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else {
            throw NSError(domain: "VoiceMode", code: 3, userInfo: [NSLocalizedDescriptionKey: "the microphone isn't available right now"])
        }
        let voicePlayer = player
        // nil = the mic's own format, so a sample-rate mismatch can't crash it.
        input.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] buffer, _ in
            guard let self = self else { return }
            self.micLevel = VoiceModePlugin.level(buffer)
            // Without echo cancellation the mic would hear AXIS itself, so it's ignored while AXIS talks.
            if !self.muted && (self.useVoiceProcessing || !voicePlayer.isPlaying) { self.request?.append(buffer) }
        }
        player.installTap(onBus: 0, bufferSize: 1024, format: playFormat) { [weak self] buffer, _ in
            self?.outLevel = VoiceModePlugin.level(buffer)
        }
        tapsInstalled = true
        engine.prepare()
        do {
            try engine.start()
        } catch {
            lastError = error.localizedDescription
            // Try once more without echo cancellation before giving up.
            guard useVoiceProcessing else { throw error }
            useVoiceProcessing = false
            try startEngine()
        }
    }

    /// Stops the engine and removes taps, only on nodes that are attached (anything else crashes).
    private func releaseEngine() {
        if engine.isRunning { engine.stop() }
        if tapsInstalled {
            engine.inputNode.removeTap(onBus: 0)
            if player.engine != nil { player.removeTap(onBus: 0) }
            tapsInstalled = false
        }
        if player.engine != nil { engine.detach(player) }
    }
    private var tapsInstalled = false
    private func stopPlayer() { if player.engine != nil { player.stop() } }

    /// Loudness of a buffer as 0...1 (roughly: quiet room ~0.05, normal talking 0.3-0.7).
    private static func level(_ buffer: AVAudioPCMBuffer) -> Float {
        guard let ch = buffer.floatChannelData, buffer.frameLength > 0 else { return 0 }
        let n = Int(buffer.frameLength)
        var sum: Float = 0
        for i in 0..<n { let v = ch[0][i]; sum += v * v }
        let rms = sqrt(sum / Float(n))
        let db = 20 * log10(max(rms, 0.000_01))
        return max(0, min(1, (db + 55) / 45))
    }

    // MARK: - Hearing what you say

    private func startRecognition() {
        guard running, let rec = recognizer else { return }
        heard = ""
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        req.taskHint = .dictation
        if #available(iOS 16.0, *) { req.addsPunctuation = true }
        request = req
        task = rec.recognitionTask(with: req) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self = self, self.running, self.request === req else { return }
                if let result = result {
                    let text = result.bestTranscription.formattedString
                    if !text.isEmpty && text != self.heard {
                        self.heard = text
                        self.notifyListeners("partial", data: ["text": text])
                        // You stopped talking: send what you said.
                        self.silenceTimer?.invalidate()
                        self.silenceTimer = Timer.scheduledTimer(withTimeInterval: self.pauseSeconds, repeats: false) { [weak self] _ in self?.endUtterance() }
                    }
                    if result.isFinal { self.endUtterance(); return }
                }
                if error != nil {
                    if !self.heard.isEmpty { self.endUtterance() } else { self.restartRecognition() }
                }
            }
        }
        // Apple limits one listening session to about a minute, so start a fresh one regularly while it's quiet.
        restartTimer?.invalidate()
        restartTimer = Timer.scheduledTimer(withTimeInterval: 50, repeats: false) { [weak self] _ in
            guard let self = self, self.heard.isEmpty else { return }
            self.restartRecognition()
        }
    }

    private func endUtterance() {
        silenceTimer?.invalidate(); silenceTimer = nil
        let text = heard.trimmingCharacters(in: .whitespacesAndNewlines)
        restartRecognition()
        if !text.isEmpty && !muted { notifyListeners("utterance", data: ["text": text]) }
    }

    private func restartRecognition() {
        silenceTimer?.invalidate(); silenceTimer = nil
        let old = task
        request?.endAudio()
        request = nil; task = nil
        old?.cancel()
        heard = ""
        if running { startRecognition() }
    }

    // MARK: - AXIS's voice

    private func decode(_ data: Data) throws -> AVAudioPCMBuffer {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("axis-\(UUID().uuidString).mp3")
        try data.write(to: url)
        defer { try? FileManager.default.removeItem(at: url) }
        let file = try AVAudioFile(forReading: url)
        let frames = AVAudioFrameCount(file.length)
        guard let source = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: max(frames, 1)) else { throw err("no memory") }
        try file.read(into: source)
        if file.processingFormat == playFormat { return source }
        guard let converter = AVAudioConverter(from: file.processingFormat, to: playFormat) else { throw err("unsupported audio") }
        let ratio = playFormat.sampleRate / file.processingFormat.sampleRate
        guard let out = AVAudioPCMBuffer(pcmFormat: playFormat, frameCapacity: AVAudioFrameCount(Double(source.frameLength) * ratio) + 1024) else { throw err("no memory") }
        var given = false
        var convError: NSError?
        converter.convert(to: out, error: &convError) { _, status in
            if given { status.pointee = .endOfStream; return nil }
            given = true
            status.pointee = .haveData
            return source
        }
        if let e = convError { throw e }
        return out
    }

    private func err(_ text: String) -> NSError { NSError(domain: "VoiceMode", code: 2, userInfo: [NSLocalizedDescriptionKey: text]) }

    private func finishClip(_ id: String, interrupted: Bool) {
        guard let call = playing.removeValue(forKey: id) else { return }
        call.resolve(["interrupted": interrupted])
    }

    // MARK: - Ending

    private func endConversation(_ reason: String) {
        guard running else { return }
        tearDown()
        notifyListeners("ended", data: ["reason": reason])
    }

    private func tearDown() {
        running = false
        observers.forEach { NotificationCenter.default.removeObserver($0) }
        observers = []
        levelTimer?.invalidate(); levelTimer = nil
        silenceTimer?.invalidate(); silenceTimer = nil
        restartTimer?.invalidate(); restartTimer = nil
        recoverTimer?.invalidate(); recoverTimer = nil
        let ids = Array(playing.keys)
        stopPlayer()
        ids.forEach { finishClip($0, interrupted: true) }
        request?.endAudio(); request = nil
        task?.cancel(); task = nil
        releaseEngine()
        if engine.inputNode.isVoiceProcessingEnabled { try? engine.inputNode.setVoiceProcessingEnabled(false) }
        // Back to playback so the rest of AXIS can read answers aloud (even with the Silent switch on).
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [])
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
    }
}
