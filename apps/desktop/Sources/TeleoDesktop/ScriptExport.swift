import Foundation

/// WebKit needs a non-existent destination. Keep partial downloads private until
/// the finish callback, even when the user has agreed to replace an existing file.
struct ScriptExport {
    let destination: URL
    let staging = FileManager.default.temporaryDirectory
        .appendingPathComponent("teleo-" + UUID().uuidString + ".part")

    func finish() throws {
        defer { discard() }
        let data = try Data(contentsOf: staging, options: .mappedIfSafe)
        try data.write(to: destination, options: .atomic)
    }

    func discard() {
        try? FileManager.default.removeItem(at: staging)
    }
}
