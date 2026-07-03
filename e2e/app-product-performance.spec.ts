import { expect, test, type Page } from "@playwright/test";

import { appPerformance } from "../src/app/app-performance";
import {
  applyToolcraftPerformanceStressFixture,
  applyToolcraftPerformanceWorkloadFixture,
  dragToolcraftCanvasViewport,
  dragToolcraftSliderByLabel,
  dragToolcraftSliderToPerformanceStressValue,
  dragToolcraftSliderToValue,
  expectToolcraftCanvasBackingPixelsForRenderScale,
  expectToolcraftCanvasViewportStable,
  expectToolcraftScenarioPerformanceBudget,
  getToolcraftFieldByLabel,
  getToolcraftPerformanceStressValue,
  getToolcraftPerformanceWorkloadValue,
  measureToolcraftAnimationFrames,
  measureToolcraftInteraction,
  selectToolcraftOption,
  waitForToolcraftAnimationFrames,
  zoomToolcraftCanvasViewport,
  type ToolcraftStressFixtureAppliers,
} from "./performance-helpers";

async function gotoApp(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator('[data-particle-canvas="true"]')).toBeVisible();
}

function baselineAppliers(page: Page): ToolcraftStressFixtureAppliers {
  return {
    particleCount: async (value) => dragToolcraftSliderToValue(page, "Count", Number(value)),
    renderScale: async (value) => dragToolcraftSliderToValue(page, "Resolution scale", Number(value)),
  };
}

function resolutionAppliers(page: Page, comboboxIndex: number): ToolcraftStressFixtureAppliers {
  return {
    resolution: async (value) => {
      const sections = page.locator("section");
      const targetSection = sections.filter({
        has: page.locator('[data-slot="control-section-header"]', {
          hasText: comboboxIndex === 0 ? "Image Export" : "Video Export",
        }),
      });
      await selectToolcraftOption(
        page,
        targetSection.getByRole("combobox").nth(1),
        String(value).toUpperCase(),
      );
    },
  };
}

function particleCountOnlyAppliers(page: Page): ToolcraftStressFixtureAppliers {
  return {
    particleCount: async (value) => dragToolcraftSliderToValue(page, "Count", Number(value)),
  };
}

function renderScaleOnlyAppliers(page: Page): ToolcraftStressFixtureAppliers {
  return {
    renderScale: async (value) => dragToolcraftSliderToValue(page, "Resolution scale", Number(value)),
  };
}

async function addWordsUpTo(page: Page, values: string[]): Promise<void> {
  const addButton = page.getByRole("button", { name: "Add word" });
  const items = page.locator('[data-slot="collection-actions-items"] input');
  while ((await items.count()) < values.length) {
    await addButton.click();
  }
  for (let index = 0; index < values.length; index += 1) {
    await items.nth(index).fill(values[index]!);
    await items.nth(index).press("Tab");
  }
}

test.describe("Word Particles product performance", () => {
  test("browser perf: filling words to the max item limit rebuilds particle targets within budget", async ({
    page,
  }) => {
    await gotoApp(page);

    const workloadValue = getToolcraftPerformanceWorkloadValue<number>(
      appPerformance,
      "words-count-workload",
    );
    await dragToolcraftSliderToValue(page, "Count", workloadValue);

    const stressWords = getToolcraftPerformanceStressValue<string[]>(
      appPerformance,
      "words-count-workload",
    );
    const items = page.locator('[data-slot="collection-actions-items"] input');

    const result = await measureToolcraftInteraction(page, async () => {
      await addWordsUpTo(page, stressWords);
    });

    await expect(items).toHaveCount(stressWords.length);
    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "words-count-workload");
  });

  test("browser perf: choosing the largest font size rebuilds glyph sampling within budget", async ({
    page,
  }) => {
    await gotoApp(page);

    const wordsWorkloadValue = getToolcraftPerformanceWorkloadValue<string[]>(
      appPerformance,
      "font-size-workload",
    );
    await addWordsUpTo(page, wordsWorkloadValue);

    const stressFontSize = getToolcraftPerformanceStressValue<{ fontSize: number }>(
      appPerformance,
      "font-size-workload",
    );
    const fontSizeInput = page.locator('input[aria-label="Font size"]');

    const result = await measureToolcraftInteraction(page, async () => {
      await fontSizeInput.fill(String(stressFontSize.fontSize));
      await fontSizeInput.press("Enter");
    });

    await expect(fontSizeInput).toHaveValue(String(stressFontSize.fontSize));
    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "font-size-workload");
  });

  test("browser perf: particle count control-drag stays within budget at max density", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceWorkloadFixture(
      page,
      appPerformance,
      "particle-count-workload",
      renderScaleOnlyAppliers(page),
    );
    await waitForToolcraftAnimationFrames(page, 3);

    await expectToolcraftCanvasBackingPixelsForRenderScale(page, '[data-particle-canvas="true"]', 2);

    await dragToolcraftSliderByLabel(page, "Count", 0.5);

    const result = await measureToolcraftInteraction(page, async () => {
      await dragToolcraftSliderToPerformanceStressValue(page, "Count", appPerformance, "particle-count-workload");
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "particle-count-workload");
  });

  test("browser perf: particle size control-drag stays within budget at max size and max density", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceWorkloadFixture(
      page,
      appPerformance,
      "particle-size-workload",
      particleCountOnlyAppliers(page),
    );

    await dragToolcraftSliderByLabel(page, "Size", 0.5);

    const result = await measureToolcraftInteraction(page, async () => {
      await dragToolcraftSliderToPerformanceStressValue(page, "Size", appPerformance, "particle-size-workload");
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "particle-size-workload");
  });

  test("browser perf: pointer radius control-drag stays within budget at max radius and max density", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceWorkloadFixture(
      page,
      appPerformance,
      "pointer-radius-workload",
      particleCountOnlyAppliers(page),
    );

    await dragToolcraftSliderByLabel(page, "Radius", 0.5);

    const result = await measureToolcraftInteraction(page, async () => {
      await dragToolcraftSliderToPerformanceStressValue(page, "Radius", appPerformance, "pointer-radius-workload");
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "pointer-radius-workload");
  });

  test("browser perf: choosing 8K image resolution stays within budget at max density", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceWorkloadFixture(
      page,
      appPerformance,
      "image-resolution-workload",
      particleCountOnlyAppliers(page),
    );

    const result = await measureToolcraftInteraction(page, async () => {
      await applyToolcraftPerformanceStressFixture(
        page,
        appPerformance,
        "image-resolution-workload",
        resolutionAppliers(page, 0),
      );
    });

    const imageExportSection = page
      .locator("section")
      .filter({ has: page.locator('[data-slot="control-section-header"]', { hasText: "Image Export" }) });
    await expect(imageExportSection.getByRole("combobox").nth(1)).toContainText("8K");
    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "image-resolution-workload");
  });

  test("browser perf: choosing 4K video resolution stays within budget at max density", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceWorkloadFixture(
      page,
      appPerformance,
      "video-resolution-workload",
      particleCountOnlyAppliers(page),
    );

    const result = await measureToolcraftInteraction(page, async () => {
      await applyToolcraftPerformanceStressFixture(
        page,
        appPerformance,
        "video-resolution-workload",
        resolutionAppliers(page, 1),
      );
    });

    const videoExportSection = page
      .locator("section")
      .filter({ has: page.locator('[data-slot="control-section-header"]', { hasText: "Video Export" }) });
    await expect(videoExportSection.getByRole("combobox").nth(1)).toContainText("4K");
    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "video-resolution-workload");
  });

  test("browser perf: hold control-drag stays responsive", async ({ page }) => {
    await gotoApp(page);

    const result = await measureToolcraftInteraction(page, async () => {
      await dragToolcraftSliderByLabel(page, "Hold", 0.2);
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "motion-hold-change");
  });

  test("browser perf: wander control-drag stays responsive", async ({ page }) => {
    await gotoApp(page);

    const result = await measureToolcraftInteraction(page, async () => {
      await dragToolcraftSliderByLabel(page, "Wander", 0.8);
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "motion-wander-change");
  });

  test("browser perf: reactive toggle stays responsive", async ({ page }) => {
    await gotoApp(page);

    const reactiveField = await getToolcraftFieldByLabel(page, "Reactive");
    const reactiveSwitch = reactiveField.getByRole("switch");

    const result = await measureToolcraftInteraction(page, async () => {
      await reactiveSwitch.click();
    });

    await expect(reactiveSwitch).toHaveAttribute("data-unchecked", "");
    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "pointer-enabled-change");
  });

  test("browser perf: force mode toggle stays responsive", async ({ page }) => {
    await gotoApp(page);

    const forceField = await getToolcraftFieldByLabel(page, "Force");

    const result = await measureToolcraftInteraction(page, async () => {
      await forceField.getByRole("button", { name: "Attract" }).click();
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "pointer-mode-change");
  });

  test("browser perf: gradient edits stay responsive", async ({ page }) => {
    await gotoApp(page);

    const gradientField = page
      .locator('[data-slot="field"]')
      .filter({ hasText: /^Gradient/ })
      .first();
    const angleInput = gradientField.locator('input[data-slot="input-group-control"]').first();

    const result = await measureToolcraftInteraction(page, async () => {
      await angleInput.fill("45");
      await angleInput.press("Enter");
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "color-gradient-change");
  });

  test("browser perf: include background toggle stays responsive", async ({ page }) => {
    await gotoApp(page);

    const backgroundSection = page
      .locator("section")
      .filter({ has: page.locator('[data-slot="control-section-header"]', { hasText: "Background" }) });
    const includeSwitch = backgroundSection.getByRole("switch");

    const result = await measureToolcraftInteraction(page, async () => {
      await includeSwitch.click();
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "background-include-change");
  });

  test("browser perf: background color change stays responsive", async ({ page }) => {
    await gotoApp(page);

    const backgroundSection = page
      .locator("section")
      .filter({ has: page.locator('[data-slot="control-section-header"]', { hasText: "Background" }) });
    const hexInput = backgroundSection.locator('input[data-slot="input"]');

    const result = await measureToolcraftInteraction(page, async () => {
      await hexInput.fill("#334455");
      await hexInput.press("Enter");
    });

    await backgroundSection.getByRole("button", { name: "Pick background" }).click();
    await expect(page.locator('[data-slot="style-guide-color-surface"]').first()).toBeVisible();
    await page.keyboard.press("Escape");

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "background-color-change");
  });

  test("browser perf: image format change stays responsive", async ({ page }) => {
    await gotoApp(page);

    const imageExportSection = page
      .locator("section")
      .filter({ has: page.locator('[data-slot="control-section-header"]', { hasText: "Image Export" }) });

    const result = await measureToolcraftInteraction(page, async () => {
      await selectToolcraftOption(page, imageExportSection.getByRole("combobox").first(), "JPG");
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "image-format-change");
  });

  test("browser perf: video format change stays responsive", async ({ page }) => {
    await gotoApp(page);

    const videoExportSection = page
      .locator("section")
      .filter({ has: page.locator('[data-slot="control-section-header"]', { hasText: "Video Export" }) });

    const result = await measureToolcraftInteraction(page, async () => {
      await selectToolcraftOption(page, videoExportSection.getByRole("combobox").first(), "WebM");
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "video-format-change");
  });

  test("browser perf: particle field animation holds frame budget at max density and max resolution scale", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceStressFixture(
      page,
      appPerformance,
      "particle-field-stress-frame",
      baselineAppliers(page),
    );

    const result = await measureToolcraftAnimationFrames(page, 120);

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "particle-field-stress-frame");
  });

  test("browser perf: viewport zoom stays smooth at max density and max resolution scale", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceStressFixture(
      page,
      appPerformance,
      "viewport-zoom-stress",
      baselineAppliers(page),
    );

    const result = await measureToolcraftInteraction(page, async () => {
      await zoomToolcraftCanvasViewport(page, 2);
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "viewport-zoom-stress");
  });

  test("browser perf: dragging the canvas viewport while animating stays smooth at max density", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceStressFixture(
      page,
      appPerformance,
      "animation-viewport-drag",
      baselineAppliers(page),
    );

    const result = await measureToolcraftInteraction(page, async () => {
      await dragToolcraftCanvasViewport(page);
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "animation-viewport-drag");
  });

  test("browser perf: timeline playback holds frame budget", async ({ page }) => {
    await gotoApp(page);

    const playPauseButton = page.getByRole("button", { name: /Play playback|Pause playback/ });
    const isPlaying = (await playPauseButton.getAttribute("aria-label")) === "Pause playback";

    const result = await measureToolcraftInteraction(page, async () => {
      if (!isPlaying) {
        await page.getByRole("button", { name: "Play playback" }).click();
      }
      await waitForToolcraftAnimationFrames(page, 120);
    });

    expectToolcraftScenarioPerformanceBudget(result, appPerformance, "timeline-playback-frame");
  });

  test("browser perf: exporting an 8K PNG completes within budget at max density", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceWorkloadFixture(
      page,
      appPerformance,
      "export-copy-image",
      particleCountOnlyAppliers(page),
    );

    await applyToolcraftPerformanceStressFixture(
      page,
      appPerformance,
      "export-copy-image",
      resolutionAppliers(page, 0),
    );

    const startedAt = Date.now();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export PNG" }).click(),
    ]);
    const exportMs = Date.now() - startedAt;

    expect(await download.path()).toBeTruthy();
    expectToolcraftScenarioPerformanceBudget({ exportMs }, appPerformance, "export-copy-image");
  });

  test("browser perf: exporting a 4K video completes within budget at max density", async ({
    page,
  }) => {
    await gotoApp(page);

    await applyToolcraftPerformanceWorkloadFixture(
      page,
      appPerformance,
      "export-copy-video",
      particleCountOnlyAppliers(page),
    );

    await applyToolcraftPerformanceStressFixture(
      page,
      appPerformance,
      "export-copy-video",
      resolutionAppliers(page, 1),
    );

    const startedAt = Date.now();
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 60000 }),
      page.getByRole("button", { name: "Export Video" }).click(),
    ]);
    const exportMs = Date.now() - startedAt;

    expect(await download.path()).toBeTruthy();
    expectToolcraftScenarioPerformanceBudget({ exportMs }, appPerformance, "export-copy-video");
  });

  test("browser perf: initial particle preview renders within budget", async ({ page }) => {
    const startedAt = Date.now();
    const result = await measureToolcraftInteraction(page, async () => {
      await gotoApp(page);
    });
    const previewMs = Date.now() - startedAt;

    expectToolcraftScenarioPerformanceBudget(
      { ...result, previewMs, renderMs: previewMs },
      appPerformance,
      "particle-preview-render",
    );
  });

  test("browser perf: canvas viewport stays stable while the particle field animates", async ({
    page,
  }) => {
    await gotoApp(page);

    await expectToolcraftCanvasViewportStable(page, async () => {
      await waitForToolcraftAnimationFrames(page, 120);
    });
  });
});
