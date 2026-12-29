import { test, expect } from "@playwright/test";
import { dictionaries } from "../../apps/web/src/i18n";

for (const locale of ["en", "uk", "ru"] as const)
  test(`${locale}: teleo. opens straight in the studio, nothing covers it`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // Real visitors are not automated browsers.
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "webdriver", { get: () => false }),
    );
    await page.goto(`/studio?lang=${locale}`);
    await expect(page.locator(".workspace")).toBeVisible();
    await expect(page.locator(".app-shell")).not.toHaveAttribute("inert", "");
    await page.waitForTimeout(1500);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(
      page.getByText(dictionaries[locale].tourEditorBody),
    ).toHaveCount(0);
  });
