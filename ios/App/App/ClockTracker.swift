import Foundation
import CoreLocation
import UserNotifications
import UIKit
import Capacitor

/// Keeps reporting the phone's location while someone is on the clock at an event, even with the phone locked or
/// RyzeOS in the background, so the server can clock them out when they leave the event (src/components/events/geofence.tsx).
/// Uses "While Using the App" location plus the location background mode: iOS shows the blue location pill while it runs.
@objc(ClockTrackerPlugin)
public class ClockTrackerPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "ClockTrackerPlugin"
    public let jsName = "ClockTracker"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
    ]

    private let manager = CLLocationManager()
    private var url: URL?
    private var token: String?
    private var every: TimeInterval = 60
    private var lastSent = Date.distantPast
    private var sending = false
    private var pendingStart: CAPPluginCall?

    override public func load() {
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        manager.distanceFilter = 25
        manager.pausesLocationUpdatesAutomatically = false
        manager.activityType = .other
    }

    @objc func start(_ call: CAPPluginCall) {
        guard let u = call.getString("url").flatMap(URL.init(string:)), let t = call.getString("token") else {
            call.reject("url and token are required"); return
        }
        DispatchQueue.main.async {
            let same = self.token == t && self.url == u
            self.url = u; self.token = t
            self.every = max(20, call.getDouble("everySeconds") ?? 60)
            if !same { self.lastSent = .distantPast }
            switch self.manager.authorizationStatus {
            case .notDetermined:
                self.pendingStart = call
                self.manager.requestWhenInUseAuthorization()
            case .denied, .restricted:
                call.resolve(["permission": "denied"])
            default:
                self.begin()
                call.resolve(["permission": "granted"])
            }
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.end(); call.resolve() }
    }

    private func begin() {
        manager.allowsBackgroundLocationUpdates = true
        manager.showsBackgroundLocationIndicator = true
        manager.startUpdatingLocation()
    }

    private func end() {
        manager.stopUpdatingLocation()
        manager.allowsBackgroundLocationUpdates = false
        url = nil; token = nil
    }

    public func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        guard let call = pendingStart, m.authorizationStatus != .notDetermined else { return }
        pendingStart = nil
        if m.authorizationStatus == .authorizedWhenInUse || m.authorizationStatus == .authorizedAlways {
            begin(); call.resolve(["permission": "granted"])
        } else {
            call.resolve(["permission": "denied"])
        }
    }

    public func locationManager(_ m: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let loc = locations.last, let url = url, let token = token, !sending,
              Date().timeIntervalSince(lastSent) >= every else { return }
        sending = true
        lastSent = Date()
        // Give the request time to finish if iOS is about to suspend the app.
        var task: UIBackgroundTaskIdentifier = .invalid
        task = UIApplication.shared.beginBackgroundTask(withName: "clock-ping") { UIApplication.shared.endBackgroundTask(task) }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: [
            "token": token, "lat": loc.coordinate.latitude, "lng": loc.coordinate.longitude, "accuracy": loc.horizontalAccuracy,
        ])
        URLSession.shared.dataTask(with: req) { data, response, _ in
            DispatchQueue.main.async {
                self.sending = false
                defer { UIApplication.shared.endBackgroundTask(task) }
                let status = (response as? HTTPURLResponse)?.statusCode ?? 0
                let json = data.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
                guard (json["clockedOut"] as? Bool) == true || status == 401 else { return }
                // Clocked out (left the event, clocked out somewhere else, or the pass ran out): stop tracking.
                self.end()
                let why = json["why"] as? String
                self.notifyListeners("clockedOut", data: ["why": why as Any])
                if let why = why, UIApplication.shared.applicationState != .active { self.localNotice(why) }
            }
        }.resume()
    }

    public func locationManager(_ m: CLLocationManager, didFailWithError error: Error) { /* keep waiting for the next reading */ }

    private func localNotice(_ text: String) {
        let c = UNMutableNotificationContent()
        c.title = "Clocked out"
        c.body = text
        c.sound = .default
        c.userInfo = ["url": "/events/me"]
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "clocked-out", content: c, trigger: nil))
    }
}
