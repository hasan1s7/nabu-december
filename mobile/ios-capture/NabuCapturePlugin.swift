import Foundation
import Capacitor

@objc(NabuCapturePlugin)
public class NabuCapturePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NabuCapturePlugin"
    public let jsName = "NabuCapture"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getPending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearPending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "bindAccount", returnType: CAPPluginReturnPromise)
    ]

    private func perform(_ call: CAPPluginCall, action: () throws -> [String: Any]) {
        do { call.resolve(try action()) }
        catch { call.reject("The private share handoff is unavailable. Open Nabu, sign in, and share again.",
                            "NATIVE_CAPTURE_UNAVAILABLE") }
    }

    @objc func bindAccount(_ call: CAPPluginCall) {
        perform(call) {
            try NabuCaptureStore().bind(accountID: call.getString("accountId"))
            return [:]
        }
    }

    @objc func getPending(_ call: CAPPluginCall) {
        perform(call) {
            guard let capture = try NabuCaptureStore().read() else { return [:] }
            return ["capture": capture.bridgeValue]
        }
    }

    @objc func clearPending(_ call: CAPPluginCall) {
        perform(call) {
            if let id = call.getString("id"), UUID(uuidString: id) == nil {
                throw NabuCaptureError.invalid
            }
            try NabuCaptureStore().clear(id: call.getString("id"))
            return [:]
        }
    }
}
