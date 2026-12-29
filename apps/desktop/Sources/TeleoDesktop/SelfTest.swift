// An automatic check of the finished app, used by CI (.github/workflows/mac-test.yml).
// Runs only when TELEO_SELFTEST names a folder: creates a script, opens Reader,
// plays a recording to the chosen recognizer and saves a picture and a report.

import AppKit
import WebKit

@MainActor
final class SelfTest {
    private weak var browser: BrowserController?
    private let folder: URL
    private let engine: String
    private let name: String
    private let text: String
    private let seconds: Double
    /// Time to study the script before Read is pressed.
    private let pause: Double
    private var step = 0
    private var page: Any = NSNull()
    let address = URL(string: "https://teleo.cc/studio?lang=en")!

    init?(browser: BrowserController) {
        let environment = ProcessInfo.processInfo.environment
        guard let folder = environment["TELEO_SELFTEST"], let audio = environment["TELEO_SELFTEST_AUDIO"],
            let text = environment["TELEO_SELFTEST_TEXT"]
        else { return nil }
        self.browser = browser
        self.folder = URL(fileURLWithPath: folder)
        self.text = text
        engine = environment["TELEO_SELFTEST_ENGINE"] ?? "vosk"
        seconds = Double(environment["TELEO_SELFTEST_SECONDS"] ?? "") ?? 12
        pause = Double(environment["TELEO_SELFTEST_WAIT"] ?? "") ?? 4
        if audio != "microphone" { browser.speech.recording = URL(fileURLWithPath: audio) }
        name = environment["TELEO_SELFTEST_NAME"] ?? engine
        try? FileManager.default.createDirectory(at: self.folder, withIntermediateDirectories: true)
    }

    func pageLoaded() {
        step += 1
        let current = step
        Task { @MainActor in
            do {
                if current == 1 { try await write() } else if current == 2 { try await read() }
            } catch { finish(["error": "\(error)"]) }
        }
    }

    private func run(_ script: String, _ arguments: [String: Any] = [:]) async throws -> Any? {
        try await browser?.webView.callAsyncJavaScript(
            Self.helpers + script, arguments: arguments, in: nil, contentWorld: .page)
    }

    private static let helpers = """
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const until = async (find, what) => {
          for (let i = 0; i < 100; i++) { const x = find(); if (x) return x; await wait(100); }
          throw new Error('not found: ' + what);
        };
        const button = (name) => [...document.querySelectorAll('button')].find((b) =>
          (b.getAttribute('aria-label') || b.textContent).trim() === name && b.getClientRects().length);

        """

    private func write() async throws {
        _ = try await run(
            """
            await until(() => document.querySelector('.workspace'), 'workspace');
            await wait(2000);
            localStorage.setItem('teleo.voiceEngine', engine);
            if (!button('New script')) (await until(() => button('Library'), 'Library')).click();
            (await until(() => button('New script'), 'New script')).click();
            const area = await until(() => document.querySelector('.editor textarea'), 'editor');
            await wait(300);
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(area, text);
            area.dispatchEvent(new Event('input', { bubbles: true }));
            area.blur();
            await wait(1500);
            """, ["engine": engine, "text": text])
        page = try await run(
            """
            const library = document.querySelector('.library');
            return { visible: document.visibilityState, library: library && getComputedStyle(library).opacity,
              animations: document.getAnimations().map((a) => (a.animationName || 'transition') + ' ' + a.playState + ' ' + a.currentTime) };
            """) ?? NSNull()
        await picture("studio-\(name)")
        browser?.reload()  // the script must survive this
    }

    private func read() async throws {
        let before = try await run(
            """
            const area = await until(() => document.querySelector('.editor textarea'), 'editor after reload');
            await until(() => area.value === text, 'saved script');
            await wait(pause * 1000);
            const dialogs = document.querySelectorAll('[role=dialog]').length;
            (await until(() => button('Read'), 'Read')).click();
            (await until(() => button('Follow my voice'), 'microphone')).click();
            return { dialogs, source: document.querySelector('.reader-top .voice-source-picker')?.textContent };
            """, ["text": text, "pause": pause])
        try await Task.sleep(nanoseconds: UInt64(seconds * 1_000_000_000))
        let after = try await run(
            """
            const h = CSS.highlights?.get('teleo-voice-read');
            return { read: h ? [...h].map((r) => r.toString()).join(' ') : null,
              alert: document.querySelector('.reader [role=alert]')?.textContent ?? null,
              status: document.querySelector('.voice-status')?.textContent ?? null };
            """)
        await picture("reader-\(name)")
        finish(["before": before ?? NSNull(), "after": after ?? NSNull()])
    }

    private func picture(_ name: String) async {
        guard let image = try? await browser?.webView.takeSnapshot(configuration: nil),
            let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
            let png = bitmap.representation(using: .png, properties: [:])
        else { return }
        try? png.write(to: folder.appendingPathComponent(name + ".png"))
    }

    private func finish(_ result: [String: Any]) {
        var report = result
        report["page"] = page
        report["history"] = browser?.speech.history ?? ""
        if let data = try? JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys]) {
            try? data.write(to: folder.appendingPathComponent("result-\(name).json"))
        }
        NSApp.terminate(nil)
    }
}
