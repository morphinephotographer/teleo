import { describe, expect, it } from "vitest";
import { TranscriptPieces } from "../packages/protocol/remote-voice";
import { repeatsDrafts } from "../apps/web/src/voice-follow";

const agent = (chrome: number, rest = "") =>
  `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)${rest} Chrome/${chrome}.0.0.0 Mobile Safari/537.36`;

describe("speech from an Android phone", () => {
  it("knows which browsers repeat every draft", () => {
    expect(repeatsDrafts(agent(156))).toBe(true);
    expect(repeatsDrafts(agent(130, " SamsungBrowser/28.0"))).toBe(true);
    expect(repeatsDrafts(agent(157))).toBe(false);
    expect(
      repeatsDrafts(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
      ),
    ).toBe(false);
  });
  it("sends a long session in pieces, each word once", () => {
    const words = Array.from({ length: 400 }, (_, i) => `word${i}`);
    const pieces = new TranscriptPieces();
    let heard: string[] = [],
      piece: string[] = [],
      restarts = 0;
    for (let n = 1; n <= words.length; n++) {
      const frame = pieces.next(words.slice(0, n).join(" "), n === 1);
      expect(frame!.text.length).toBeLessThanOrEqual(600);
      if (frame!.restart) {
        restarts++;
        heard = [...heard, ...piece];
      }
      piece = frame!.text.split(" ");
    }
    expect([...heard, ...piece]).toEqual(words);
    expect(restarts).toBeGreaterThan(3);
    // Nothing new was said, then a new session began.
    const full = new TranscriptPieces();
    const long = words.slice(0, 70).join(" ");
    expect(full.next(long, true)?.restart).toBe(true);
    expect(full.next(long, false)).toBeNull();
    expect(full.next(long + " next", false)).toEqual({
      text: "next",
      restart: true,
    });
    expect(full.next("hello", true)).toEqual({ text: "hello", restart: true });
  });
});
