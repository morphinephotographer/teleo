// Run with the adjacent test-export.sh script. No user documents are touched.
import Foundation

@main struct ExportTest {
    static func main() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: root, withIntermediateDirectories: false)
        defer { try? fm.removeItem(at: root) }
        let file = root.appendingPathComponent("Сценарій.txt")
        let original = Data("первый дубль".utf8)
        let updated = Data("Другий дубль 🎬".utf8)
        func verify(_ job: ScriptExport, _ expected: Data) throws {
            let actual = try Data(contentsOf: file)
            precondition(actual == expected && !fm.fileExists(atPath: job.staging.path))
        }
        let first = ScriptExport(destination: file)
        try original.write(to: first.staging)
        try first.finish()
        try verify(first, original)
        let partial = ScriptExport(destination: file)
        try updated.prefix(2).write(to: partial.staging)
        partial.discard()
        try verify(partial, original)
        do { try partial.finish(); fatalError("accepted missing input") } catch {}
        try verify(partial, original)
        let invalid = ScriptExport(destination: root)
        try updated.write(to: invalid.staging)
        do { try invalid.finish(); fatalError("replaced directory") } catch {}
        try verify(invalid, original)
        let second = ScriptExport(destination: file)
        try updated.write(to: second.staging)
        let before = try Data(contentsOf: file)
        precondition(before == original)
        try second.finish()
        try verify(second, updated)
        print("PASS: create, cancel, missing input, failed write, replace")
    }
}
