/**
 * Speech recognition of teleo. for Mac (apps/desktop, Speech.swift).
 *
 * The Mac app owns the microphone and the recognizers (Apple Speech and Vosk).
 * This class gives them the shape of the browser's SpeechRecognition, so
 * VoiceFollow and the script alignment work the same everywhere.
 *
 * Native → page: `window.__teleoSpeech(id, type, detail)` with type
 * start | partial | final | error | end. Page → native: the `teleoSpeech`
 * message handler with { command, id, engine, lang, text, position }.
 */
export type MacEngine = "apple" | "vosk";

type Bridge = { postMessage(message: unknown): void };
type NativeWindow = Window & {
  webkit?: { messageHandlers?: { teleoSpeech?: Bridge } };
  __teleoSpeech?: (id: number, type: string, detail?: string) => void;
};

function bridge(): Bridge | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as NativeWindow).webkit?.messageHandlers?.teleoSpeech;
}

export function macSpeechAvailable() {
  return !!bridge();
}

const engineKey = "teleo.voiceEngine";
export function macEngine(): MacEngine {
  try {
    return localStorage.getItem(engineKey) === "vosk" ? "vosk" : "apple";
  } catch {
    return "apple";
  }
}
export function setMacEngine(engine: MacEngine) {
  try {
    localStorage.setItem(engineKey, engine);
  } catch {
    /* The choice lasts until the window closes. */
  }
}

/**
 * Every result carries the whole transcript since the last restart, and the
 * script is matched against all of it. After this many finished words the next
 * phrase starts a new transcript, so an hour of reading stays fast.
 */
const RESTART_WORDS = 300;

/**
 * Lets the Mac app study the script before anyone speaks: it loads the
 * recognizer and prepares the script's words, so listening starts at once and
 * mishears less. Called when a script opens and after edits.
 */
export function prepareMacSpeech(text: string, lang: string) {
  bridge()?.postMessage({
    command: "prepare",
    engine: macEngine(),
    lang,
    text,
    position: 0,
  });
}

let lastId = 0;
const sessions = new Map<number, NativeRecognition>();

export class NativeRecognition {
  lang = "";
  continuous = true;
  interimResults = true;
  maxAlternatives = 1;
  /** Script and read position: the recognizers prefer words that are in it. */
  context: { text: string; position: number } | null = null;
  onresult:
    | ((event: {
        results: ArrayLike<
          ArrayLike<{ transcript: string }> & { isFinal: boolean }
        >;
        restart?: boolean;
      }) => void)
    | null = null;
  onerror: ((event: { error: string; message?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
  private id = 0;
  private finished = "";
  private restart = false;
  private told = 0;

  /** The reader has moved on: the words to expect are now further ahead. */
  follow(position: number) {
    if (!this.id || Math.abs(position - this.told) < 150) return;
    this.told = position;
    bridge()?.postMessage({ command: "position", id: this.id, position });
  }

  start() {
    if (this.id) throw new Error("InvalidStateError");
    this.id = ++lastId;
    this.finished = "";
    this.restart = false;
    this.told = this.context?.position ?? 0;
    sessions.set(this.id, this);
    (window as NativeWindow).__teleoSpeech = (id, type, detail) =>
      sessions.get(id)?.receive(type, detail);
    bridge()!.postMessage({
      command: "start",
      id: this.id,
      engine: macEngine(),
      lang: this.lang,
      text: this.context?.text ?? "",
      position: this.context?.position ?? 0,
    });
  }
  stop() {
    if (this.id) bridge()?.postMessage({ command: "stop", id: this.id });
  }
  abort() {
    if (!this.id) return;
    this.stop();
    sessions.delete(this.id);
    this.id = 0;
  }

  private receive(type: string, detail = "") {
    if (type === "start") this.onstart?.();
    else if (type === "error") {
      const split = detail.indexOf(":");
      this.onerror?.(
        split < 0
          ? { error: detail }
          : { error: detail.slice(0, split), message: detail.slice(split + 1) },
      );
    } else if (type === "end") {
      sessions.delete(this.id);
      this.id = 0;
      this.onend?.();
    } else if (type === "partial" || type === "final") {
      const isFinal = type === "final";
      const transcript = `${this.finished} ${detail}`.trim();
      if (transcript) {
        const restart = this.restart;
        this.restart = false;
        this.onresult?.({
          results: [Object.assign([{ transcript }], { isFinal })],
          restart,
        });
      }
      if (isFinal) {
        this.finished = transcript;
        if (transcript.split(/\s+/).length >= RESTART_WORDS) {
          this.finished = "";
          this.restart = true;
        }
      }
    }
  }
}
