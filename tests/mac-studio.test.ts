import { dictionaries } from "../apps/web/src/i18n";
import { Playback } from "../packages/protocol/domain";
import { describe, expect, it } from "vitest";
import {
  prepareTake,
  scriptMeta,
  readable,
  macLabel,
} from "../apps/web/src/mac-studio";
describe("Mac studio", () => {
  it.each(["togglePlay", "play"] as const)(
    "replays a finished take with %s and preserves a pause",
    (action) => {
      const engine = new Playback();
      engine.maximum = 250;
      engine.position = 250;
      expect(prepareTake(engine, action)).toBe(true);
      engine.command({ action });
      expect(engine.playing).toBe(true);
      expect(engine.position).toBe(0);
      engine.position = 137;
      engine.command({ action: "pause" });
      expect(prepareTake(engine, action)).toBe(false);
      expect(engine.position).toBe(137);
    },
  );
  it("clears the countdown when pausing", () => {
    const engine = new Playback();
    engine.playing = true;
    engine.countdown = 3;
    prepareTake(engine, "togglePlay");
    engine.command({ action: "togglePlay" });
    expect(engine.countdown).toBe(0);
    expect(engine.playing).toBe(false);
  });
  it.each([
    ["", false],
    [" \n\t  ", false],
    ["\u00a0", false],
    ["Один", true],
  ])("gates empty reader for %s", (value, result) =>
    expect(readable(String(value))).toBe(result),
  );
  it.each([
    [1, "слово"],
    [2, "слова"],
    [4, "слова"],
    [5, "слов"],
    [11, "слов"],
    [21, "слово"],
    [144, "слова"],
  ])("shows %i with correct inflection", (n, word) =>
    expect(scriptMeta("ru", Number(n), 1)).toContain(n + " " + word + " ·"),
  );
  it("shows short and long estimates", () => {
    expect(scriptMeta("uk", 11, 1)).toBe("11 слів · ≈ 4 с");
    expect(scriptMeta("ru", 4, 1)).toBe("4 слова · ≈ 2 с");
    expect(scriptMeta("en", 150, 1)).toBe("150 words · ≈ 1:00");
    expect(scriptMeta("en", 150, 2)).toBe("150 words · ≈ 30 s");
    expect(scriptMeta("en", 1, 3)).toBe("1 word · ≈ 1 s");
  });
  it("names both navigation directions", () => {
    for (const l of ["ru", "uk", "en"] as const)
      expect(dictionaries[l].exit).not.toBe(macLabel(l, "collapse"));
  });
});

describe("localized menus", () => {
  it("names the voice and export menus in every language", () => {
    for (const lang of ["ru", "uk", "en"] as const) {
      expect(macLabel(lang, "voiceShort")).toBe(
        { en: "Recognition", ru: "Распознавание", uk: "Розпізнавання" }[lang],
      );
      expect(dictionaries[lang].exportText).toContain(".txt");
      expect(dictionaries[lang].exportMenu).not.toContain(".txt");
    }
  });
});
