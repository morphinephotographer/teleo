// Speech recognition for voice follow: one microphone, two recognizers.
//
// Apple: the system's Speech framework, all languages of macOS Dictation.
// Vosk:  the streaming Russian model, always on this Mac.
//
// The page (apps/web/src/native-speech.ts) asks for a session and receives
// start, partial, final, error and end; matching the words to the script
// stays in the page. Nothing here stores audio or recognized words.

import AVFoundation
import CSherpaOnnx
import Speech

/// Receives microphone audio on the audio thread, reports on the main thread.
protocol SpeechEngine: AnyObject {
    func start()
    func feed(_ buffer: AVAudioPCMBuffer)
    func stop()
}

enum SpeechEvent {
    /// Words said from now on are recognized without delay.
    case ready
    case partial(String)
    case final(String)
    /// A code the page explains to the reader; listening is over.
    case failed(String)
}

/// Words the reader is expected to say: the script without [cues].
struct SpeechScript {
    let text: String
    /// UTF-16 offset of the next unread word.
    let position: Int

    private static func spoken(_ text: String) -> String {
        text.replacingOccurrences(of: "\\[[^\\]]*\\]", with: ". ", options: .regularExpression)
    }

    /// Phrases without punctuation, in reading order.
    private static func phrases(of text: String) -> [[Substring]] {
        spoken(text).split(whereSeparator: { ".,!?:;…\n\r—–()«»\"/".contains($0) })
            .map { $0.split(whereSeparator: \.isWhitespace) }
            .filter { !$0.isEmpty }
    }

    /// What comes next in short pieces and single longer words, for Apple's contextualStrings
    /// (the system reads up to 100 of them).
    func upcoming(from position: Int) -> [String] {
        let units = Array(text.utf16.dropFirst(max(0, position)).prefix(4000))
        var seen = Set<String>(), pieces: [String] = [], words: [String] = []
        for phrase in Self.phrases(of: String(decoding: units, as: UTF16.self)) {
            for start in stride(from: 0, to: phrase.count, by: 3) where pieces.count < 50 {
                let piece = phrase[start..<min(start + 3, phrase.count)].joined(separator: " ")
                if piece.count >= 5, seen.insert(piece.lowercased()).inserted { pieces.append(piece) }
            }
            for word in phrase where word.count >= 6 && words.count < 50 {
                if seen.insert(word.lowercased()).inserted { words.append(String(word)) }
            }
        }
        return pieces + words
    }

    /// The whole script in pieces of up to eight words, for Apple's custom language model.
    var trainingPhrases: [String] {
        var seen = Set<String>(), result: [String] = []
        for phrase in Self.phrases(of: text) {
            for start in stride(from: 0, to: phrase.count, by: 6) {
                let piece = phrase[start..<min(start + 8, phrase.count)].joined(separator: " ")
                if seen.insert(piece).inserted { result.append(piece) }
            }
            if result.count >= 3000 { break }
        }
        return result
    }

    /// Phrases of the script as Vosk hotwords, "phrase one/phrase two". The model knows а–я only,
    /// so numbers are given the way they are read aloud.
    var russianPhrases: String {
        let text = Self.numbersInWords(self.text).precomposedStringWithCanonicalMapping.lowercased()
            .replacingOccurrences(of: "ё", with: "е")
        var result: [String] = []
        for phrase in Self.phrases(of: text) {
            let words = phrase.joined(separator: " ").split(whereSeparator: { !("а"..."я").contains($0) })
            if !words.isEmpty { result.append(words.joined(separator: " ")) }
            if result.count == 3000 { break }
        }
        return result.joined(separator: "/")
    }

    private static func numbersInWords(_ text: String) -> String {
        guard let digits = try? NSRegularExpression(pattern: "\\d{1,3}(?:[ \u{00A0}\u{202F}]\\d{3})+(?!\\d)|\\d{1,9}") else { return text }
        let speller = NumberFormatter()
        speller.numberStyle = .spellOut
        speller.locale = Locale(identifier: "ru_RU")
        var result = text
        for match in digits.matches(in: text, range: NSRange(text.startIndex..., in: text)).reversed() {
            guard let range = Range(match.range, in: result), let number = Int(result[range].filter(\.isNumber)),
                let words = speller.string(from: NSNumber(value: number))
            else { continue }
            // The system puts invisible hyphens inside long numbers.
            result.replaceSubrange(range, with: " \(words.replacingOccurrences(of: "\u{00AD}", with: "")) ")
        }
        return result.replacingOccurrences(of: "%", with: " процентов ")
    }
}

// MARK: - Apple

/// Apple's on-device recognizer can learn a text before it is read (macOS 14 and later).
/// The model is built from the open script, stays on this Mac, and is replaced by the next one.
@available(macOS 14, *)
final class ScriptLanguageModel {
    static let shared = ScriptLanguageModel()
    // Main thread only.
    private(set) var ready: (key: String, configuration: SFSpeechLanguageModel.Configuration)?
    private var building = ""

    private static func key(_ script: SpeechScript, _ language: String) -> String { language + "\n" + script.text }

    func configuration(for script: SpeechScript, language: String) -> SFSpeechLanguageModel.Configuration? {
        ready?.key == Self.key(script, language) ? ready?.configuration : nil
    }

    func prepare(_ script: SpeechScript, language: String, log: @escaping (String) -> Void) {
        let key = Self.key(script, language)
        guard ready?.key != key, building != key,
            SFSpeechRecognizer(locale: Locale(identifier: language))?.supportsOnDeviceRecognition == true
        else { return }
        building = key
        let phrases = script.trainingPhrases, began = Date()
        Task.detached(priority: .utility) {
            let result: Result<SFSpeechLanguageModel.Configuration, Error>
            do { result = .success(try await Self.build(phrases, language)) } catch { result = .failure(error) }
            DispatchQueue.main.async {
                let shared = Self.shared
                guard shared.building == key else { return }  // the script has changed since
                shared.building = ""
                switch result {
                case .success(let configuration):
                    shared.ready = (key, configuration)
                    log(String(format: "apple learned the script: %d phrases, %.1f s", phrases.count, Date().timeIntervalSince(began)))
                case .failure(let error): log("apple could not learn the script: \(error.localizedDescription)")
                }
            }
        }
    }

    private static func build(_ phrases: [String], _ language: String) async throws -> SFSpeechLanguageModel.Configuration {
        let files = FileManager.default
        let root = files.temporaryDirectory.appendingPathComponent("teleo-script-model", isDirectory: true)
        let folder = root.appendingPathComponent(UUID().uuidString, isDirectory: true)
        // Only the open script is kept.
        for old in (try? files.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? [] {
            try? files.removeItem(at: old)
        }
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        let data = SFCustomLanguageModelData(
            locale: Locale(identifier: language), identifier: "cc.teleo.script", version: folder.lastPathComponent)
        for phrase in phrases { data.insert(phraseCount: .init(phrase: phrase, count: 20)) }
        let source = folder.appendingPathComponent("script.bin")
        try await data.export(to: source)
        let configuration = SFSpeechLanguageModel.Configuration(
            languageModel: folder.appendingPathComponent("model"), vocabulary: folder.appendingPathComponent("words"))
        try await SFSpeechLanguageModel.prepareCustomLanguageModel(
            for: source, clientIdentifier: "cc.teleo.desktop", configuration: configuration)
        try? files.removeItem(at: source)
        return configuration
    }
}

final class AppleEngine: SpeechEngine {
    private let recognizer: SFSpeechRecognizer
    private let script: SpeechScript
    private let language: String
    private let report: (SpeechEvent) -> Void
    private let log: (String) -> Void
    private let lock = NSLock()
    private var request: SFSpeechAudioBufferRecognitionRequest?  // guarded by lock
    // Main thread only.
    private var task: SFSpeechRecognitionTask?
    private var generation = 0
    private var running = false
    private var onDevice: Bool
    private var phrase = ""
    private var phraseChanged = Date()
    private var taskStarted = Date()
    private var failures = 0
    /// Next unread word; the hints of the next request start here.
    var position: Int
    /// The learned script, until it fails once.
    private var trustsLearned = true
    private var usesLearned = false
    private var timer: Timer?

    init?(
        language: String, script: SpeechScript, log: @escaping (String) -> Void,
        report: @escaping (SpeechEvent) -> Void
    ) {
        guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: language)) else { return nil }
        self.recognizer = recognizer
        self.script = script
        self.language = language
        self.position = script.position
        self.report = report
        self.log = log
        // On this Mac there is no one-minute limit and no network delay.
        self.onDevice = recognizer.supportsOnDeviceRecognition
    }

    func start() {
        running = true
        log("apple \(recognizer.locale.identifier), on this Mac: \(onDevice)")
        begin()
        report(.ready)
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in self?.rotate() }
    }

    func feed(_ buffer: AVAudioPCMBuffer) {
        lock.lock()
        request?.append(buffer)
        lock.unlock()
    }

    func stop() {
        running = false
        timer?.invalidate()
        timer = nil
        endTask()
    }

    private func endTask() {
        generation += 1
        lock.lock()
        let old = request
        request = nil
        lock.unlock()
        old?.endAudio()
        task?.cancel()
        task = nil
    }

    private func begin() {
        guard running else { return }
        endTask()
        let current = generation
        let next = SFSpeechAudioBufferRecognitionRequest()
        next.shouldReportPartialResults = true
        next.taskHint = .dictation
        next.addsPunctuation = false
        next.contextualStrings = script.upcoming(from: position)
        next.requiresOnDeviceRecognition = onDevice
        usesLearned = false
        if #available(macOS 14, *), onDevice, trustsLearned,
            let learned = ScriptLanguageModel.shared.configuration(for: script, language: language)
        {
            next.customizedLanguageModel = learned
            usesLearned = true
        }
        phrase = ""
        taskStarted = Date()
        phraseChanged = Date()
        lock.lock()
        request = next
        lock.unlock()
        task = recognizer.recognitionTask(with: next) { [weak self] result, error in
            let text = result?.bestTranscription.formattedString
            let isFinal = result?.isFinal ?? false
            let problem = error as NSError?
            DispatchQueue.main.async {
                self?.receive(text: text, isFinal: isFinal, problem: problem, generation: current)
            }
        }
    }

    private func receive(text: String?, isFinal: Bool, problem: NSError?, generation: Int) {
        guard running, generation == self.generation else { return }
        if let text, !text.isEmpty {
            failures = 0
            // After a pause the system can drop what it heard before; keep it as a finished phrase.
            if text.count * 10 < phrase.count * 6, !phrase.lowercased().hasPrefix(text.lowercased().prefix(12)) {
                report(.final(phrase))
            }
            if text != phrase {
                phrase = text
                phraseChanged = Date()
                if !isFinal { report(.partial(text)) }
            }
        }
        if let problem {
            finishPhrase()
            recover(from: problem)
        } else if isFinal {
            finishPhrase()
            begin()
        }
    }

    private func finishPhrase() {
        if !phrase.isEmpty { report(.final(phrase)) }
        phrase = ""
    }

    /// Apple's servers stop after a minute; long texts slow matching down. Start anew in a pause.
    private func rotate() {
        guard running, task != nil else { return }
        let age = Date().timeIntervalSince(taskStarted), quiet = Date().timeIntervalSince(phraseChanged)
        let due = onDevice ? phrase.count > 1500 : age > 40
        guard (due && quiet > 0.7) || (!onDevice && age > 56) else { return }
        finishPhrase()
        begin()
    }

    private func recover(from problem: NSError) {
        // 1110: no speech heard. Quiet readers are normal.
        if problem.code == 1110 { begin(); return }
        log("apple error \(problem.domain) \(problem.code): \(problem.localizedDescription)")
        endTask()
        if problem.domain == "kLSRErrorDomain", problem.code == 201 {
            // Dictation is off: this Mac does not recognize by itself, Apple's servers still may.
            if onDevice {
                log("apple: switching to Apple's servers")
                onDevice = false
                begin()
                return
            }
            report(.failed("mac-dictation:\(problem.localizedDescription)"))
            return
        }
        if usesLearned {
            log("apple: continuing without the learned script")
            trustsLearned = false
            begin()
            return
        }
        failures += 1
        if onDevice, failures >= 2 {
            log("apple: switching to Apple's servers")
            onDevice = false
            failures = 0
        } else if failures > 5 {
            report(.failed("mac-dictation:\(problem.localizedDescription)"))
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25 * Double(max(1, failures))) { [weak self] in
            guard let self, self.running, self.task == nil else { return }
            self.begin()
        }
    }
}

// MARK: - Vosk

/// The loaded model; loading takes a moment, so it is kept for the next session.
private final class VoskModel {
    let recognizer: OpaquePointer

    init?(directory: URL, vocabulary: URL) {
        var strings: [UnsafeMutablePointer<CChar>] = []
        defer { strings.forEach { free($0) } }
        func c(_ value: String) -> UnsafePointer<CChar> {
            let copy = strdup(value)!
            strings.append(copy)
            return UnsafePointer(copy)
        }
        func file(_ name: String) -> UnsafePointer<CChar> { c(directory.appendingPathComponent(name).path) }
        var config = SherpaOnnxOnlineRecognizerConfig()
        config.feat_config.sample_rate = 16000
        config.feat_config.feature_dim = 80
        config.model_config.transducer.encoder = file("encoder.int8.onnx")
        config.model_config.transducer.decoder = file("decoder.onnx")
        config.model_config.transducer.joiner = file("joiner.int8.onnx")
        config.model_config.tokens = file("tokens.txt")
        config.model_config.num_threads = 1
        config.model_config.provider = c("cpu")
        config.model_config.modeling_unit = c("bpe")
        config.model_config.bpe_vocab = c(vocabulary.path)
        config.decoding_method = c("modified_beam_search")
        config.max_active_paths = 4
        config.hotwords_score = 1.5
        config.enable_endpoint = 1
        config.rule1_min_trailing_silence = 2.4
        config.rule2_min_trailing_silence = 1.2
        config.rule3_min_utterance_length = 60
        guard let recognizer = SherpaOnnxCreateOnlineRecognizer(&config) else { return nil }
        self.recognizer = recognizer
    }
    deinit { SherpaOnnxDestroyOnlineRecognizer(recognizer) }
}

final class VoskEngine: SpeechEngine {
    private static let queue = DispatchQueue(label: "cc.teleo.vosk", qos: .userInteractive)
    private static var model: VoskModel?  // queue only

    private let script: SpeechScript
    private let report: (SpeechEvent) -> Void
    private let log: (String) -> Void
    private var stream: OpaquePointer?  // queue only
    private var last = ""  // queue only
    private var stopped = false  // queue only

    /// Loads the model and reads the script before the microphone is on.
    static func prepare(_ script: SpeechScript, log: @escaping (String) -> Void) {
        queue.async {
            let began = Date(), loaded = model != nil
            loadModel()
            guard model != nil, prepared?.text != script.text || !loaded else { return }
            let phrases = script.russianPhrases
            prepared = (script.text, phrases)
            let count = phrases.split(separator: "/").count
            let note = String(format: "vosk learned the script: %d phrases, %.1f s", count, Date().timeIntervalSince(began))
            DispatchQueue.main.async { log(note) }
        }
    }
    private static var prepared: (text: String, phrases: String)?  // queue only

    /// Before the app quits: waits for recognition in progress, which must not outlive the app.
    static func close() {
        closed = true
        queue.sync { model = nil }
    }
    private static var closed = false  // set once, on quitting

    private static func loadModel() {
        guard !closed, model == nil, let resources = Bundle.main.resourceURL else { return }
        model = VoskModel(
            directory: resources.appendingPathComponent("vosk-ru"),
            vocabulary: resources.appendingPathComponent("vosk-ru-bpe.vocab"))
    }

    init(script: SpeechScript, log: @escaping (String) -> Void, report: @escaping (SpeechEvent) -> Void) {
        self.script = script
        self.report = report
        self.log = log
    }

    func start() {
        Self.queue.async { [self] in
            guard !stopped else { return }
            let began = Date()
            Self.loadModel()
            guard let model = Self.model else {
                send(.failed("vosk-model"), "vosk: the model did not load")
                return
            }
            let phrases = Self.prepared.flatMap { $0.text == script.text ? $0.phrases : nil } ?? script.russianPhrases
            stream = phrases.isEmpty
                ? SherpaOnnxCreateOnlineStream(model.recognizer)
                : SherpaOnnxCreateOnlineStreamWithHotwords(model.recognizer, phrases)
            send(.ready, String(format: "vosk ready in %.2f s", Date().timeIntervalSince(began)))
        }
    }

    func feed(_ buffer: AVAudioPCMBuffer) {
        guard let channels = buffer.floatChannelData, buffer.frameLength > 0 else { return }
        // Copied here: the audio system reuses the buffer after this returns.
        let samples = Array(UnsafeBufferPointer(start: channels[0], count: Int(buffer.frameLength)))
        let rate = Int32(buffer.format.sampleRate)
        Self.queue.async { [self] in recognize(samples, rate) }
    }

    func stop() {
        Self.queue.async { [self] in
            stopped = true
            if let stream { SherpaOnnxDestroyOnlineStream(stream) }
            stream = nil
        }
    }

    private func recognize(_ samples: [Float], _ rate: Int32) {
        guard !stopped, !Self.closed, let stream, let recognizer = Self.model?.recognizer else { return }
        SherpaOnnxOnlineStreamAcceptWaveform(stream, rate, samples, Int32(samples.count))
        while !Self.closed, SherpaOnnxIsOnlineStreamReady(recognizer, stream) == 1 {
            SherpaOnnxDecodeOnlineStream(recognizer, stream)
        }
        var text = ""
        if let result = SherpaOnnxGetOnlineStreamResult(recognizer, stream) {
            text = String(cString: result.pointee.text).trimmingCharacters(in: .whitespaces)
            SherpaOnnxDestroyOnlineRecognizerResult(result)
        }
        if SherpaOnnxOnlineStreamIsEndpoint(recognizer, stream) == 1 {
            SherpaOnnxOnlineStreamReset(recognizer, stream)
            if !text.isEmpty { send(.final(text)) }
            last = ""
        } else if text != last, !text.isEmpty {
            last = text
            send(.partial(text))
        }
    }

    private func send(_ event: SpeechEvent, _ note: String? = nil) {
        DispatchQueue.main.async { [report, log] in
            if let note { log(note) }
            report(event)
        }
    }
}

// MARK: - Audio

/// Microphone buffers; follows the system's input device when it changes.
final class Microphone {
    private let engine = AVAudioEngine()
    private let onBuffer: (AVAudioPCMBuffer) -> Void
    private var observer: NSObjectProtocol?

    init(onBuffer: @escaping (AVAudioPCMBuffer) -> Void) { self.onBuffer = onBuffer }

    /// False when this Mac has no usable input.
    func start() -> Bool {
        guard listen() else { return false }
        observer = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
        ) { [weak self] _ in
            // Headphones plugged in, microphone switched.
            guard let self else { return }
            self.engine.inputNode.removeTap(onBus: 0)
            _ = self.listen()
        }
        return true
    }

    private func listen() -> Bool {
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { return false }
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [onBuffer] buffer, _ in onBuffer(buffer) }
        engine.prepare()
        do {
            try engine.start()
            return true
        } catch {
            input.removeTap(onBus: 0)
            return false
        }
    }

    func stop() {
        if let observer { NotificationCenter.default.removeObserver(observer) }
        observer = nil
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
    }
}

/// Plays a recording to the recognizer at normal speed (automatic check only, see SelfTest.swift).
final class RecordedAudio {
    private let timer = DispatchSource.makeTimerSource(queue: DispatchQueue(label: "cc.teleo.recording"))

    init?(url: URL, onBuffer: @escaping (AVAudioPCMBuffer) -> Void) {
        guard let file = try? AVAudioFile(forReading: url) else { return nil }
        let size = AVAudioFrameCount(file.processingFormat.sampleRate / 10)
        timer.schedule(deadline: .now(), repeating: 0.1)
        timer.setEventHandler {
            guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: size) else { return }
            if file.framePosition < file.length, (try? file.read(into: buffer, frameCount: size)) != nil,
                buffer.frameLength > 0
            {
                onBuffer(buffer)
            } else {
                buffer.frameLength = size  // silence after the end; the memory starts zeroed
                if let data = buffer.floatChannelData {
                    for channel in 0..<Int(buffer.format.channelCount) {
                        data[channel].update(repeating: 0, count: Int(size))
                    }
                }
                onBuffer(buffer)
            }
        }
        timer.resume()
    }
    func stop() { timer.cancel() }
}

// MARK: - Sessions

/// Main thread only.
final class SpeechService {
    /// (session, type, detail) for the page.
    var emit: (Int, String, String) -> Void = { _, _, _ in }
    /// Set by the automatic check: listen to this file instead of the microphone.
    var recording: URL?
    private var id = 0
    private var engine: SpeechEngine?
    private var microphone: Microphone?
    private var recorded: RecordedAudio?
    private var notes: [String] = []
    private var results = 0

    /// What happened, without a single recognized word: for Help → Copy Voice Report.
    var history: String { notes.joined(separator: "\n") }

    private func log(_ note: String) {
        let time = DateFormatter.localizedString(from: Date(), dateStyle: .none, timeStyle: .medium)
        notes.append("\(time) \(note)")
        if notes.count > 300 { notes.removeFirst(100) }
    }

    func handle(_ message: [String: Any]) {
        if message["command"] as? String == "prepare" { return prepare(message) }
        guard let id = message["id"] as? Int else { return }
        switch message["command"] as? String {
        case "start":
            let script = SpeechScript(
                text: message["text"] as? String ?? "", position: message["position"] as? Int ?? 0)
            start(
                id: id, vosk: message["engine"] as? String == "vosk",
                language: message["lang"] as? String ?? "", script: script)
        case "position":
            if id == self.id, let position = message["position"] as? Int { (engine as? AppleEngine)?.position = position }
        case "stop":
            if id == self.id { stop() }
        default: break
        }
    }

    /// A script was opened or edited: get ready to recognize it.
    private func prepare(_ message: [String: Any]) {
        let language = message["lang"] as? String ?? ""
        let script = SpeechScript(text: message["text"] as? String ?? "", position: 0)
        let note: (String) -> Void = { [weak self] in self?.log($0) }
        if message["engine"] as? String == "vosk" {
            if language.hasPrefix("ru") { VoskEngine.prepare(script, log: note) }
        } else if #available(macOS 14, *) {
            ScriptLanguageModel.shared.prepare(script, language: language, log: note)
        }
    }

    func stop() {
        if engine != nil { log("stopped, \(results) results") }
        id = 0
        microphone?.stop()
        microphone = nil
        recorded?.stop()
        recorded = nil
        engine?.stop()
        engine = nil
    }

    private func fail(_ code: String) {
        log("failed: \(code)")
        let failed = id
        stop()
        emit(failed, "error", code)
        emit(failed, "end", "")
    }

    private func start(id: Int, vosk: Bool, language: String, script: SpeechScript) {
        stop()
        self.id = id
        results = 0
        log("start \(vosk ? "vosk" : "apple") \(language), \(script.text.count) characters")
        if vosk, !language.hasPrefix("ru") { return fail("mac-vosk-language") }
        allowed(speech: !vosk) { [weak self] ok in
            guard let self, self.id == id else { return }
            guard ok else { return self.fail("mac-permission") }
            self.listen(id: id, vosk: vosk, language: language, script: script)
        }
    }

    private func listen(id: Int, vosk: Bool, language: String, script: SpeechScript) {
        let report: (SpeechEvent) -> Void = { [weak self] event in
            guard let self, self.id == id else { return }
            switch event {
            case .ready: self.emit(id, "start", "")
            case .partial(let text):
                self.results += 1
                self.emit(id, "partial", text)
            case .final(let text): self.emit(id, "final", text)
            case .failed(let code): self.fail(code)
            }
        }
        let note: (String) -> Void = { [weak self] in self?.log($0) }
        let engine: SpeechEngine
        if vosk {
            engine = VoskEngine(script: script, log: note, report: report)
        } else {
            guard let apple = AppleEngine(language: language, script: script, log: note, report: report) else {
                return fail("language-not-supported")
            }
            engine = apple
        }
        self.engine = engine
        engine.start()
        guard self.id == id else { return }
        let feed: (AVAudioPCMBuffer) -> Void = { [weak engine] in engine?.feed($0) }
        if let recording {
            recorded = RecordedAudio(url: recording, onBuffer: feed)
            if recorded == nil { return fail("audio-capture") }
        } else {
            let microphone = Microphone(onBuffer: feed)
            guard microphone.start() else { return fail("audio-capture") }
            self.microphone = microphone
        }
    }

    /// Asks once for the microphone and, for Apple, for speech recognition.
    private func allowed(speech: Bool, then done: @escaping (Bool) -> Void) {
        let askSpeech = {
            guard speech else { return done(true) }
            SFSpeechRecognizer.requestAuthorization { status in
                DispatchQueue.main.async { done(status == .authorized) }
            }
        }
        if recording != nil { return askSpeech() }
        AVCaptureDevice.requestAccess(for: .audio) { ok in
            DispatchQueue.main.async { ok ? askSpeech() : done(false) }
        }
    }
}
