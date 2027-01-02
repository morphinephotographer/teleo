import { expect, type Locator, type Page } from "@playwright/test";
import { dictionaries, type Locale } from "../../apps/web/src/i18n";
export async function chooseSelect(trigger: Locator, value: string) {
  if (await trigger.evaluate((el) => el.tagName === "SELECT")) {
    await trigger.selectOption(value);
    return;
  }
  await trigger.click();
  const id = await trigger.getAttribute("aria-controls");
  const popup = trigger.page().locator(`[id="${id}"]`);
  await expect(popup).toBeVisible();
  await popup.locator(`[data-value="${value}"]`).click();
  await expect(popup).not.toBeVisible();
}
export async function openSettings(
  page: Page,
  t: typeof dictionaries.en,
  tab?: "playback" | "text" | "appearance",
) {
  const settings = page.locator(".library-settings-content");
  if (!(await settings.isVisible())) {
    const library = page.locator(".library");
    if (!(await library.isVisible())) {
      await page.locator("header .topbar-library").click();
    }
    await library
      .getByRole("button", { name: t.appSettings, exact: true })
      .click();
  }
  await expect(settings).toBeVisible();
  void tab;
  return settings;
}
export async function chooseStudioLanguage(page: Page, locale: Locale) {
  const current = (await page.locator("html").getAttribute("lang")) as Locale;
  const settings = await openSettings(page, dictionaries[current]);
  await settings
    .locator(`.settings-language-option:has(input[value="${locale}"])`)
    .click();
  await expect(
    settings.locator(`input[type="radio"][value="${locale}"]`),
  ).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("lang", locale);
}
export async function closeSettings(page: Page, t: typeof dictionaries.en) {
  const back = page
    .locator(".library-settings-heading")
    .getByRole("button", { name: t.back, exact: true });
  if (await back.isVisible()) await back.click();
}
export async function disconnectPhone(phone: Page, t: typeof dictionaries.en) {
  await phone
    .getByRole("button", { name: t.advancedSettings, exact: true })
    .click();
  await phone
    .locator(".remote-list")
    .getByRole("button")
    .filter({ hasText: t.studio })
    .click();
  await phone.getByRole("button", { name: t.revoke, exact: true }).click();
}

export async function managePhone(page: Page, t: typeof dictionaries.en) {
  const dialog = page.getByRole("dialog", {
    name: t.remoteConnection,
    exact: true,
  });
  if (!(await dialog.isVisible()))
    await page
      .locator("header")
      .getByRole("button", { name: t.remoteConnection, exact: true })
      .click();
  return dialog;
}

export async function remoteValue(
  phone: Page,
  t: typeof dictionaries.en,
  key: "fontSize" | "lineHeight" | "textWidth",
) {
  if (!(await phone.locator(".remote-settings-page").isVisible()))
    await phone
      .getByRole("button", { name: t.advancedSettings, exact: true })
      .click();
  await phone
    .locator(".remote-settings-page .remote-list")
    .getByRole("button")
    .filter({ hasText: t[key] })
    .click();
  return phone
    .locator(".remote-settings-page")
    .getByRole("slider", { name: t[key], exact: true });
}
export async function closeRemoteValue(phone: Page, t: typeof dictionaries.en) {
  await phone
    .locator(".remote-settings-page")
    .getByRole("button", { name: t.back, exact: true })
    .click();
  await phone
    .locator(".remote-settings-page")
    .getByRole("button", { name: t.back, exact: true })
    .click();
}
export async function setTimer(
  page: Page,
  t: typeof dictionaries.en,
  n: number,
) {
  if (await page.locator(".reader-dock").isVisible()) {
    await prepareReader(page, t);
    const tools = page.locator(".dock-countdown");
    if (!(await tools.isVisible()))
      await page
        .locator(".reader-dock")
        .getByRole("button", { name: t.timer, exact: true })
        .click();
    await tools
      .getByRole("button", {
        name: n ? `${n} ${t.seconds}` : t.off,
        exact: true,
      })
      .click();
    return;
  }
  // Desktop toolbar: one round button cycles Off → 3 → 5 → 10 s.
  const target = `${t.timer}: ${n ? `${n} ${t.seconds}` : t.off}`;
  const cycle = page.locator(".reader-controls .dock-timer");
  for (let i = 0; i < 4; i++) {
    if ((await cycle.getAttribute("aria-label")) === target) return;
    await cycle.click();
  }
  await expect(cycle).toHaveAttribute("aria-label", target);
}

/** The compact reader exits inside its own header; windowed Reader uses Studio's Read/Exit button. */
export async function exitReader(page: Page) {
  const compact = page.locator(".reader .reader-exit");
  if (await compact.isVisible()) await compact.click();
  else await page.locator("header .topbar-read.reading").click();
  await expect(page.locator(".reader")).toHaveCount(0);
}
/** Legacy workspace scenarios deliberately use windowed Reader; dedicated v1.2 tests cover viewport fill. */
export async function prepareReader(page: Page, t: typeof dictionaries.en) {
  await expect(page.locator(".reader")).toBeVisible();
  if (await page.locator(".app-shell.immersive").count())
    await page
      .locator(".reader-top")
      .getByRole("button", { name: t.fullscreen, exact: true })
      .click();
  const expand = page
    .locator(".reader-dock")
    .getByRole("button", { name: t.expandControls, exact: true });
  if (await expand.isVisible()) await expand.click();
}
export async function readerTypography(
  page: Page,
  t: typeof dictionaries.en,
  key: "fontSize" | "lineHeight" | "textWidth",
) {
  const dock = page.locator(".reader-dock");
  if (await dock.isVisible()) {
    await prepareReader(page, t);
    return dock.getByRole("slider", { name: t[key], exact: true });
  }
  const input = page
    .locator(".reader-controls")
    .getByRole("slider", { name: t[key], exact: true });
  if (!(await input.isVisible()))
    await page
      .locator(".reader-controls")
      .getByRole("button", { name: t[key], exact: true })
      .click();
  return input;
}

/** Titles are document metadata, edited through the existing tools menu. */
export async function renameCurrentScript(
  page: Page,
  t: typeof dictionaries.en,
  name: string,
) {
  await page.locator(".editor-tools-trigger").click();
  await page
    .getByRole("menuitem", { name: t.renameScript, exact: true })
    .click();
  const dialog = page.getByRole("dialog", {
    name: t.renameScript,
    exact: true,
  });
  await dialog.getByRole("textbox", { name: t.title, exact: true }).fill(name);
  await dialog.getByRole("button", { name: t.save, exact: true }).click();
  await expect(dialog).not.toBeVisible();
}
export function currentScriptTitle(page: Page) {
  return page.locator(".script-selector > .picker-trigger > span:first-child");
}
