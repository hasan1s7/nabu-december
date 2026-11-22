// Nabu's explicit Share Extension handoff. No network, credentials or analytics.
// Compiled into both the containing app and extension; only extension-safe APIs.
import Foundation
import CryptoKit

enum NabuCaptureError: Error {
    case unavailable, invalid, signInRequired, changedAccount
}

struct NabuPendingCapture: Codable {
    let id: String
    let kind: String
    let text: String
    let title: String
    let createdAt: Int64
    let expiresAt: Int64
    let ownerKey: String

    var bridgeValue: [String: Any] {
        ["id": id, "kind": kind, "text": text, "title": title,
         "createdAt": createdAt, "expiresAt": expiresAt]
    }
}

private struct NabuCaptureBinding: Codable {
    let accountHash: String
    let key: String
    var expiresAt: Int64
}

private struct NabuCaptureState: Codable {
    var schemaVersion = 1
    var binding: NabuCaptureBinding?
    var pending: NabuPendingCapture?
}

final class NabuCaptureStore {
    static let lifetime: Int64 = 600_000
    private let group: String
    private let now: () -> Int64

    init(bundle: Bundle = .main, now: @escaping () -> Int64 = {
        Int64(Date().timeIntervalSince1970 * 1000)
    }) throws {
        guard let group = bundle.object(forInfoDictionaryKey: "NabuCaptureAppGroup") as? String,
              group.hasPrefix("group."), !group.contains("$(") else {
            throw NabuCaptureError.unavailable
        }
        self.group = group
        self.now = now
    }

    static func validText(_ text: String, maximum: Int = 20_000) -> Bool {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
              text.utf16.count <= maximum else { return false }
        return !text.unicodeScalars.contains { scalar in
            let v = scalar.value
            return v <= 8 || v == 11 || v == 12 || (v >= 14 && v <= 31) || v == 127
        }
    }

    private func mutate<T>(discardInvalid: Bool = false, _ body: (inout NabuCaptureState) throws -> T) throws -> T {
        guard let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else {
            throw NabuCaptureError.unavailable
        }
        var directory = container.appendingPathComponent("NabuCapture", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true,
                                               attributes: [.protectionKey: FileProtectionType.complete])
        var excluded = URLResourceValues()
        excluded.isExcludedFromBackup = true
        try directory.setResourceValues(excluded)
        let file = directory.appendingPathComponent("handoff.json", isDirectory: false)
        var coordinationError: NSError?
        var result: Result<T, Error>?
        // A single coordinated state file makes replacement, account clearing,
        // and acknowledgement atomic across the app and extension processes.
        NSFileCoordinator().coordinate(writingItemAt: file, options: [], error: &coordinationError) { url in
            do {
                var state = NabuCaptureState()
                if FileManager.default.fileExists(atPath: url.path) {
                    do {
                        let bytes = try Data(contentsOf: url)
                        guard bytes.count <= 128_000 else { throw NabuCaptureError.invalid }
                        state = try JSONDecoder().decode(NabuCaptureState.self, from: bytes)
                        guard state.schemaVersion == 1 else { throw NabuCaptureError.invalid }
                    } catch {
                        guard discardInvalid else { throw error }
                        state = NabuCaptureState()
                    }
                }
                let clock = now()
                if let binding = state.binding, binding.expiresAt <= clock {
                    state = NabuCaptureState()
                }
                if let pending = state.pending,
                   pending.expiresAt <= clock || pending.createdAt > clock + 30_000 ||
                    pending.expiresAt - pending.createdAt != Self.lifetime ||
                    pending.ownerKey != state.binding?.key {
                    state.pending = nil
                }
                // Persist expiry cleanup even if the requested operation is
                // rejected (for example, sharing after the account expired).
                let bodyResult = Result { try body(&state) }
                if state.binding == nil && state.pending == nil {
                    if FileManager.default.fileExists(atPath: url.path) {
                        try FileManager.default.removeItem(at: url)
                    }
                } else {
                    let bytes = try JSONEncoder().encode(state)
                    try bytes.write(to: url, options: [.atomic, .completeFileProtection])
                    var protectedURL = url
                    try protectedURL.setResourceValues(excluded)
                }
                result = bodyResult
            } catch { result = .failure(error) }
        }
        if let error = coordinationError { throw error }
        guard let result = result else { throw NabuCaptureError.unavailable }
        return try result.get()
    }

    // Called by the containing app only. The shared container stores a hash and
    // random binding key, never cookies, CSRF strings, passwords or API tokens.
    func bind(accountID: String?) throws {
        let hash: String?
        if let value = accountID {
            guard Self.validText(value, maximum: 256) else { throw NabuCaptureError.invalid }
            hash = SHA256.hash(data: Data(("nabu-capture-account-v1:" + value).utf8))
                .map { String(format: "%02x", $0) }.joined()
        } else { hash = nil }
        try mutate(discardInvalid: accountID == nil) { state in
            guard let hash = hash else { state = NabuCaptureState(); return }
            let expiry = now() + 3_600_000
            if state.binding?.accountHash != hash {
                state.pending = nil
                state.binding = NabuCaptureBinding(accountHash: hash, key: UUID().uuidString, expiresAt: expiry)
            } else { state.binding?.expiresAt = expiry }
        }
    }

    func currentBinding() throws -> String {
        try mutate { state in
            guard let key = state.binding?.key else { throw NabuCaptureError.signInRequired }
            return key
        }
    }

    // Called only after the Share Extension's explicit confirmation button.
    // An account change since preview invalidates the confirmation.
    func prepare(text: String, title: String, expectedBinding: String) throws {
        guard Self.validText(text), Self.validText(title, maximum: 100) else {
            throw NabuCaptureError.invalid
        }
        try mutate { state in
            guard let key = state.binding?.key else { throw NabuCaptureError.signInRequired }
            guard key == expectedBinding else { throw NabuCaptureError.changedAccount }
            let time = now()
            state.pending = NabuPendingCapture(id: UUID().uuidString.lowercased(), kind: "share",
                text: text, title: title, createdAt: time, expiresAt: time + Self.lifetime, ownerKey: key)
        }
    }

    func read() throws -> NabuPendingCapture? {
        try mutate { state in state.pending }
    }

    func clear(id: String?) throws {
        try mutate(discardInvalid: id == nil) { state in
            if let id = id {
                if state.pending?.id == id { state.pending = nil }
            } else { state = NabuCaptureState() }
        }
    }
}
