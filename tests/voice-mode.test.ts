import { describe, expect, it } from "vitest";
import { voiceMode } from "../apps/web/src/voice-mode";
const base = {
  native: false,
  local: true,
  connected: false,
  source: "local",
  engine: "vosk",
  language: "en-US",
} as const;
describe("recognition and input are independent", () => {
  it.each(["en-US", "ru-RU", "uk-UA"])(
    "uses browser speech on Windows and Android without a Mac bridge (%s)",
    (language) => {
      expect(voiceMode({ ...base, language })).toMatchObject({
        kind: "browser",
        ready: true,
      });
    },
  );
  it("does not route offline audio to Apple on an incompatible script", () => {
    expect(voiceMode({ ...base, native: true })).toMatchObject({
      kind: "vosk",
      ready: false,
    });
    expect(
      voiceMode({ ...base, native: true, language: "ru-RU" }),
    ).toMatchObject({ kind: "vosk", ready: true });
    expect(voiceMode({ ...base, native: true, engine: "apple" })).toMatchObject(
      { kind: "apple", ready: true },
    );
  });
  it("allows paired phone when the browser has no local recognizer", () => {
    expect(voiceMode({ ...base, local: false }).ready).toBe(false);
    expect(
      voiceMode({ ...base, local: false, source: "phone", connected: true }),
    ).toMatchObject({ kind: "phone", ready: true });
  });
  it("does not activate the Mac mic when a phone disconnects", () => {
    expect(voiceMode({ ...base, native: true, source: "phone" })).toMatchObject(
      { kind: "phone", ready: false },
    );
  });
});
