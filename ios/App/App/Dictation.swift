import Foundation
import AVFoundation
import Speech
import UIKit
import Capacitor

/// Talking to AXIS in the app (src/components/assistant-chat.tsx). The website's own speech recognition
/// (webkitSpeechRecognition) is blocked inside app web views on iPhone, so the app listens with Apple's
/// speech recognizer instead and sends the words back to the page as they are heard.
/// Events: "result" { text, isFinal } while listening, then "end" { text, error? } once it stops.
@objc(DictationPlugin)
public class DictationPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DictationPlugin"
    public let jsName = "Dictation"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
    ]

    /// A fresh engine every time: an old one can keep a stale mic format (after AXIS's voice played, AirPods, etc.)
    /// and installing the mic tap with it throws an exception that crashes the app (TestFlight 1.4, 2026-12-05).
    private var engine = AVAudioEngine()
    private var tapInstalled = false
    private var recognizer: SFSpeechRecognizer?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var text = ""
    private var running = false
    private var silenceTimer: Timer?

    /// Asks for speech recognition and microphone permission (first time only), then starts listening.
    /// Rejects with code "denied" when either is turned off in Settings.
    @objc func start(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "en-US"
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else {
                call.reject("Speech recognition is turned off for RyzeOS.", "denied"); return
            }
            self.askMicrophone { allowed in
                guard allowed else { call.reject("The microphone is turned off for RyzeOS.", "denied"); return }
                DispatchQueue.main.async {
                    do {
                        try self.begin(lang: lang)
                        call.resolve()
                    } catch {
                        self.cleanUp()
                        call.reject("Couldn't start listening: \(error.localizedDescription)", "failed")
                    }
                }
            }
        }
    }

    /// Stops listening. The words heard so far arrive in the "end" event.
    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.finish(nil); call.resolve() }
    }

    /// Opens RyzeOS's page in the iPhone Settings app, where Microphone and Speech Recognition can be turned on.
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }

    private func askMicrophone(_ done: @escaping (Bool) -> Void) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission { done($0) }
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission { done($0) }
        }
    }

    private func begin(lang: String) throws {
        if running { finish(nil) }
        guard let rec = SFSpeechRecognizer(locale: Locale(identifier: lang)) ?? SFSpeechRecognizer(), rec.isAvailable else {
            throw NSError(domain: "Dictation", code: 1, userInfo: [NSLocalizedDescriptionKey: "speech recognition isn't available right now"])
        }
        recognizer = rec
        text = ""

        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.duckOthers, .defaultToSpeaker, .allowBluetooth])
        try session.setActive(true, options: .notifyOthersOnDeactivation)

        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        request = req

        if engine.isRunning { engine.stop() }
        if tapInstalled { engine.inputNode.removeTap(onBus: 0); tapInstalled = false }
        engine = AVAudioEngine()
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else {
            throw NSError(domain: "Dictation", code: 2, userInfo: [NSLocalizedDescriptionKey: "the microphone isn't available right now"])
        }
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in req.append(buffer) }
        tapInstalled = true
        engine.prepare()
        try engine.start()
        running = true
        // Nothing heard at all: stop after 8 seconds, like Safari does.
        armSilenceTimer(seconds: 8)

        task = rec.recognitionTask(with: req) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self = self, self.running else { return }
                if let result = result {
                    self.text = result.bestTranscription.formattedString
                    self.notifyListeners("result", data: ["text": self.text, "isFinal": result.isFinal])
                    if result.isFinal { self.finish(nil); return }
                    // Stop on its own after a short pause, so people don't have to tap the mic again.
                    self.armSilenceTimer(seconds: 1.8)
                }
                if let error = error { self.finish(self.text.isEmpty ? error.localizedDescription : nil) }
            }
        }
    }

    private func armSilenceTimer(seconds: TimeInterval) {
        silenceTimer?.invalidate()
        silenceTimer = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in
            self?.finish(nil)
        }
    }

    private func finish(_ error: String?) {
        guard running else { return }
        running = false
        let heard = text
        cleanUp()
        var data: [String: Any] = ["text": heard]
        if let error = error { data["error"] = error }
        notifyListeners("end", data: data)
    }

    private func cleanUp() {
        silenceTimer?.invalidate(); silenceTimer = nil
        if engine.isRunning { engine.stop() }
        if tapInstalled { engine.inputNode.removeTap(onBus: 0); tapInstalled = false }
        request?.endAudio(); request = nil
        task?.cancel(); task = nil
        // Back to playback so AXIS can read answers aloud (even with the Silent switch on).
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, mode: .default, options: [])
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
    }
}
