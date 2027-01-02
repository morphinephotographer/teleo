import { test, expect, type Page } from "@playwright/test";
import { dictionaries } from "../../apps/web/src/i18n";
const t = dictionaries.en;
const text =
  "Сегодня мы поговорим о том, как устроен свет в портретной съёмке. " +
  "Главный источник всегда задаёт настроение кадра и направление взгляда.\n\n" +
  "Заполняющий свет смягчает тени, но не должен спорить с основным.";

type Message = {
  command: string;
  id: number;
  engine: string;
  lang: string;
  text: string;
  position: number;
};
/** Stands in for Speech.swift. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__sent = [];
    w.webkit = {
      messageHandlers: {
        teleoSpeech: {
          postMessage: (m: unknown) => (w.__sent as unknown[]).push(m),
        },
      },
    };
  });
});
const sent = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __sent: Message[] }).__sent,
  ) as Promise<Message[]>;
const native = (page: Page, id: number, type: string, detail?: string) =>
  page.evaluate(
    ([id, type, detail]) =>
      (
        window as unknown as {
          __teleoSpeech: (id: number, type: string, detail?: string) => void;
        }
      ).__teleoSpeech(id as number, type as string, detail as string),
    [id, type, detail] as const,
  );
const read = (page: Page) =>
  page.evaluate(() => {
    const h = (
      CSS as unknown as { highlights: Map<string, Set<Range>> }
    ).highlights.get("teleo-voice-read");
    return h ? [...h].map((r) => r.toString()).join(" ") : "";
  });
async function openReader(page: Page) {
  await page.goto("/studio?lang=en");
  const create = page
    .getByRole("button", { name: t.newScript, exact: true })
    .first();
  if (!(await create.isVisible()))
    await page
      .locator("header")
      .getByRole("button", { name: t.library, exact: true })
      .click();
  await create.click();
  await page.getByRole("textbox", { name: t.body, exact: true }).fill(text);
  await page.getByRole("textbox", { name: t.body, exact: true }).blur();
  await page.getByRole("button", { name: t.read, exact: true }).click();
}

test("Mac app: Apple by default, Vosk by choice, script sent as context", async ({
  page,
}) => {
  await openReader(page);
  const mic = page.getByRole("button", { name: t.voiceFollow, exact: true });
  await mic.click();
  const first = (await sent(page)).find((m) => m.command === "start")!;
  expect(first).toMatchObject({
    command: "start",
    engine: "apple",
    lang: "ru-RU",
    text,
  });
  await native(page, first.id, "start");
  await expect(page.locator(".voice-status")).toContainText(t.voiceListening);

  await page.locator(".reader-top .voice-source-picker > button").click();
  const recognition = page.getByRole("combobox", {
    name: "Recognition",
    exact: true,
  });
  await recognition.selectOption("vosk");
  await recognition.press("Escape");
  await expect(page.locator(".voice-status")).toHaveCount(0);
  await mic.click();
  const vosk = (await sent(page)).filter((m) => m.command === "start").at(-1)!;
  expect(vosk.engine).toBe("vosk");
  await native(page, vosk.id, "start");
  await native(page, vosk.id, "partial", "сегодня мы поговорим о том");
  await native(
    page,
    vosk.id,
    "final",
    "сегодня мы поговорим о том как устроен свет в портретной съемке",
  );
  await native(page, vosk.id, "partial", "главный источник всегда");
  await expect
    .poll(() => read(page))
    .toMatch(/съёмке\. Главный источник всегда\s*$/);
  // Messages of the finished Apple session are ignored.
  await native(page, first.id, "partial", "заполняющий свет смягчает тени но");
  expect(await read(page)).toMatch(/всегда\s*$/);
  // The choice is remembered.
  await page.reload();
  expect(
    await page.evaluate(() => localStorage.getItem("teleo.voiceEngine")),
  ).toBe("vosk");
});

test("Mac app: its own errors explain what to do", async ({ page }) => {
  await openReader(page);
  const mic = page.getByRole("button", { name: t.voiceFollow, exact: true });
  for (const [code, message] of [
    ["mac-vosk-language", t.voiceVoskLanguage],
    ["mac-permission", t.voiceMacPermission],
    ["mac-dictation:asset missing", t.voiceMacDictation],
  ] as const) {
    await mic.click();
    const id = (await sent(page))
      .filter((m) => m.command === "start")
      .at(-1)!.id;
    await native(page, id, "error", code);
    await expect(page.getByRole("alert")).toHaveText(message);
  }
});

test("Mac app: a new transcript after 300 words keeps the place", async ({
  page,
}) => {
  await openReader(page);
  await page.getByRole("button", { name: t.voiceFollow, exact: true }).click();
  const { id } = (await sent(page)).find((m) => m.command === "start")!;
  await native(page, id, "start");
  await native(page, id, "final", "сегодня мы поговорим о том как устроен");
  await native(page, id, "final", Array(300).fill("ммм").join(" "));
  await native(page, id, "partial", "свет в портретной");
  await expect.poll(() => read(page)).toMatch(/свет в портретной\s*$/);
});

test("Mac app: the script is studied before reading and followed while reading", async ({
  page,
}) => {
  await openReader(page);
  await expect
    .poll(async () =>
      (await sent(page)).filter((m) => m.command === "prepare").at(-1),
    )
    .toMatchObject({ engine: "apple", lang: "ru-RU", text });
  await page.getByRole("button", { name: t.voiceFollow, exact: true }).click();
  const start = (await sent(page)).find((m) => m.command === "start")!;
  // Reading starts at the first word: nothing is dimmed before it is said.
  expect(start.position).toBe(0);
  await native(page, start.id, "start");
  expect((await read(page)).trim()).toBe("");
  await native(
    page,
    start.id,
    "partial",
    text
      .slice(0, 190)
      .toLowerCase()
      .replace(/[^а-яё ]/g, " "),
  );
  await expect
    .poll(async () => (await sent(page)).some((m) => m.command === "position"))
    .toBe(true);
});
