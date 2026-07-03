import { expect, test } from "@playwright/test";

test("browser: Word Particles opens with the runtime shell and product controls", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.locator('[data-slot="toolcraft-runtime-app"]')).toBeVisible();
  await expect(page.getByRole("application", { name: "Canvas viewport" })).toBeVisible();
  await expect(page.locator('[data-particle-canvas="true"]')).toBeVisible();

  await expect(page.getByText("Words", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Typography", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Play playback|Pause playback/ })).toBeVisible();
});
