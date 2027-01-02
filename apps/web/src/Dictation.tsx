import { useEffect, useRef, useState } from "react";
import { Sheet, Icon } from "./ui";
import type { Key } from "./i18n";

type Result = ArrayLike<{ transcript: string }> & { isFinal: boolean };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<Result> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
function recognizer() {
  const w = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}
export function Dictation({
  open,
  t,
  language,
  onClose,
  onInsert,
}: {
  open: boolean;
  t: (key: Key) => string;
  language: string;
  onClose: () => void;
  onInsert: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const reset = () => {
    if (rec.current) {
      rec.current.onend = null;
      rec.current.onresult = null;
      rec.current.onerror = null;
      rec.current.abort();
      rec.current = null;
    }
    setListening(false);
  };
  useEffect(() => {
    if (!open) {
      reset();
      setText("");
      setError(false);
    }
    return () => {
      if (rec.current) {
        rec.current.abort();
        rec.current = null;
      }
    };
  }, [open]);
  const start = () => {
    if (rec.current) {
      rec.current.stop();
      return;
    }
    const Constructor = recognizer();
    if (!Constructor) {
      input.current?.focus();
      return;
    }
    const item = new Constructor(),
      prefix = text.trim();
    item.lang = language;
    item.continuous = false;
    item.interimResults = true;
    item.onresult = (ev) =>
      setText(
        [prefix, ...Array.from(ev.results, (r) => r[0]?.transcript || "")]
          .filter(Boolean)
          .join(" "),
      );
    item.onerror = () => {
      setError(true);
      rec.current = null;
      setListening(false);
    };
    item.onend = () => {
      rec.current = null;
      setListening(false);
    };
    rec.current = item;
    setError(false);
    try {
      item.start();
      setListening(true);
    } catch {
      rec.current = null;
      setError(true);
      setListening(false);
    }
  };
  return (
    <Sheet
      open={open}
      title={t("dictation")}
      closeLabel={t("close")}
      onClose={() => {
        reset();
        onClose();
      }}
      className="dictation-sheet"
    >
      <p>{t("dictationHint")}</p>
      <textarea
        ref={input}
        aria-label={t("dictation")}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <p role="status">{t(error ? "dictationError" : "dictationFallback")}</p>
      <div className="dictation-actions">
        <button className={listening ? "dictating" : ""} onClick={start}>
          <Icon name="microphone" />
          {t(listening ? "dictationStop" : "dictation")}
        </button>
        <button
          disabled={!text.trim() || listening}
          onClick={() => {
            reset();
            onInsert(text.trim());
          }}
        >
          {t("dictationInsert")}
        </button>
      </div>
    </Sheet>
  );
}
