import type { MacEngine } from "./native-speech";
/** A paired controller handles its own speech. Never silently fall back from offline to a network recognizer. */
export function voiceMode(input: {
  native: boolean;
  local: boolean;
  connected: boolean;
  source: "phone" | "local";
  engine: MacEngine;
  language: string;
}) {
  const russian = input.language.toLowerCase().split("-")[0] === "ru";
  const kind =
    input.source === "phone"
      ? "phone"
      : input.native
        ? input.engine
        : "browser";
  const ready =
    kind === "phone"
      ? input.connected
      : kind === "browser"
        ? input.local
        : kind === "vosk"
          ? russian
          : true;
  return { kind, ready, russian };
}
