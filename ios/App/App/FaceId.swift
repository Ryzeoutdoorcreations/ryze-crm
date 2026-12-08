import Foundation
import LocalAuthentication
import Security
import Capacitor

/// Face ID / Touch ID sign-in (src/components/face-id.tsx). After a normal password sign-in the website hands the app a
/// long random sign-in key (/api/face-id). The app keeps it in the iPhone's Keychain, locked so it can only be read
/// after Face ID / Touch ID (or the phone's passcode if Face ID fails). On the sign-in screen the app unlocks it and
/// the website trades it for a session (/api/public/face-id). Passwords are never stored on the phone.
@objc(FaceIdPlugin)
public class FaceIdPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FaceIdPlugin"
    public let jsName = "FaceId"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
    ]

    private let service = "net.ryzeos.app.face-id"
    private let savedFlag = "ryze.faceIdSaved"

    private func kind() -> (available: Bool, kind: String) {
        let ctx = LAContext()
        var err: NSError?
        let ok = ctx.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &err)
        let name: String
        switch ctx.biometryType {
        case .faceID: name = "faceId"
        case .touchID: name = "touchId"
        default: name = "none"
        }
        return (ok, name)
    }

    /// → { available, kind: "faceId" | "touchId" | "none", saved, email }
    @objc func status(_ call: CAPPluginCall) {
        let k = kind()
        let d = UserDefaults.standard
        call.resolve(["available": k.available, "kind": k.kind, "saved": d.bool(forKey: savedFlag), "email": d.string(forKey: savedFlag + ".email") ?? ""])
    }

    /// { token, email, reason } → asks for Face ID once (so the person sees it work), then stores the key.
    @objc func save(_ call: CAPPluginCall) {
        guard let token = call.getString("token"), !token.isEmpty else { call.reject("No sign-in key."); return }
        let email = call.getString("email") ?? ""
        let reason = call.getString("reason") ?? "Turn on Face ID sign-in for RyzeOS"
        let ctx = LAContext()
        ctx.localizedFallbackTitle = "Use Passcode"
        ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { ok, err in
            guard ok else { call.reject("Face ID didn't confirm.", "CANCELLED", err); return }
            guard let access = SecAccessControlCreateWithFlags(nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .userPresence, nil) else {
                call.reject("Couldn't lock the key."); return
            }
            self.deleteItem()
            let add: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: self.service,
                kSecAttrAccount as String: "session",
                kSecAttrAccessControl as String: access,
                kSecUseAuthenticationContext as String: ctx,
                kSecValueData as String: Data(token.utf8),
            ]
            let st = SecItemAdd(add as CFDictionary, nil)
            guard st == errSecSuccess else { call.reject("Couldn't save to the Keychain (\(st)). The phone needs a passcode set."); return }
            UserDefaults.standard.set(true, forKey: self.savedFlag)
            UserDefaults.standard.set(email, forKey: self.savedFlag + ".email")
            call.resolve(["saved": true])
        }
    }

    /// { reason } → Face ID prompt → { token }. Rejects with code CANCELLED when the person cancels, MISSING when nothing is saved.
    @objc func unlock(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Sign in to RyzeOS"
        DispatchQueue.global(qos: .userInitiated).async {
            let ctx = LAContext()
            ctx.localizedReason = reason
            ctx.localizedFallbackTitle = "Use Passcode"
            let q: [String: Any] = [
                kSecClass as String: kSecClassGenericPassword,
                kSecAttrService as String: self.service,
                kSecAttrAccount as String: "session",
                kSecReturnData as String: true,
                kSecMatchLimit as String: kSecMatchLimitOne,
                kSecUseAuthenticationContext as String: ctx,
            ]
            var out: CFTypeRef?
            let st = SecItemCopyMatching(q as CFDictionary, &out)
            if st == errSecSuccess, let data = out as? Data, let token = String(data: data, encoding: .utf8) {
                call.resolve(["token": token]); return
            }
            if st == errSecItemNotFound {
                UserDefaults.standard.set(false, forKey: self.savedFlag)
                call.reject("Face ID sign-in isn't set up on this phone.", "MISSING"); return
            }
            if st == errSecUserCanceled || st == errSecAuthFailed { call.reject("Cancelled.", "CANCELLED"); return }
            call.reject("Face ID didn't work (\(st)).", "FAILED")
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        deleteItem()
        UserDefaults.standard.set(false, forKey: savedFlag)
        UserDefaults.standard.removeObject(forKey: savedFlag + ".email")
        call.resolve()
    }

    private func deleteItem() {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: "session"]
        SecItemDelete(q as CFDictionary)
    }
}
