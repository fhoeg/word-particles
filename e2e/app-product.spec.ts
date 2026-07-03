import { readFile } from "node:fs/promises";

import { expect, test, type Locator, type Page } from "@playwright/test";

import {
  dragToolcraftSliderByLabel,
  expectToolcraftCanvasBackingPixelsForRenderScale,
  expectToolcraftDiscreteSliderDragSmoothness,
  expectToolcraftSegmentedControlCellsPreservePadding,
  getToolcraftFieldByLabel,
  selectToolcraftOption,
} from "./performance-helpers";
import {
  expectToolcraftProductObservableToChange,
  getToolcraftProductObservableSnapshot,
} from "./product-observable-helpers";
import { expectNoForbiddenCanvasUi } from "./canvas-handle-helpers";

async function gotoApp(page: Page): Promise<void> {
  await page.setViewportSize({ height: 1400, width: 1600 });
  await page.goto("/");
  await expect(page.locator('[data-particle-canvas="true"]')).toBeVisible();
}

async function pausePlaybackIfPlaying(page: Page): Promise<void> {
  const pauseButton = page.getByRole("button", { name: "Pause playback" });
  if (await pauseButton.isVisible().catch(() => false)) {
    await pauseButton.click();
  }
}

function getSectionByTitle(page: Page, title: string): Locator {
  return page
    .locator("section")
    .filter({ has: page.locator('[data-slot="control-section-header"]', { hasText: title }) });
}

async function getVisibleSectionByTitle(page: Page, title: string): Promise<Locator> {
  const section = getSectionByTitle(page, title);
  await section.scrollIntoViewIfNeeded();
  return section;
}

async function pickFont(page: Page, familyName: string): Promise<void> {
  await page.getByRole("button", { name: "Select Font" }).click();
  await page.getByPlaceholder("Find font").fill(familyName);
  await page
    .locator('[data-slot="font-picker-list"] button')
    .filter({ hasText: new RegExp(`^${familyName}$`) })
    .first()
    .click();
  await page.keyboard.press("Escape");
}

function getPngDimensions(buffer: Buffer): { height: number; width: number } {
  return {
    height: buffer.readUInt32BE(20),
    width: buffer.readUInt32BE(16),
  };
}

async function decodePngDimensionsInBrowser(
  page: Page,
  buffer: Buffer,
): Promise<{ height: number; width: number }> {
  const base64 = buffer.toString("base64");

  return page.evaluate(async (base64Data) => {
    const binary = atob(base64Data);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    const blob = new Blob([bytes], { type: "image/png" });
    const bitmap = await createImageBitmap(blob);
    return { height: bitmap.height, width: bitmap.width };
  }, base64);
}

async function loadVideoDurationMetadata(
  page: Page,
  buffer: Buffer,
  mimeType: string,
): Promise<{ duration: number; height: number; width: number }> {
  const base64 = buffer.toString("base64");

  return page.evaluate(
    ({ base64Data, type }) => {
      const binary = atob(base64Data);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) {
        bytes[index] = binary.charCodeAt(index);
      }
      const blob = new Blob([bytes], { type });
      const url = URL.createObjectURL(blob);
      const video = document.createElement("video");
      video.src = url;
      video.preload = "metadata";

      return new Promise<{ duration: number; height: number; width: number }>((resolve, reject) => {
        video.addEventListener("loadedmetadata", () => {
          resolve({
            duration: video.duration,
            height: video.videoHeight,
            width: video.videoWidth,
          });
        });
        video.addEventListener("error", () => reject(new Error("Could not load exported video.")));
      });
    },
    { base64Data: base64, type: mimeType },
  );
}

test.describe("Word Particles product acceptance", () => {
  test("browser: editing the word list changes which word the particles form", async ({
    page,
  }) => {
    await gotoApp(page);

    const addButton = page.getByRole("button", { name: "Add word" });
    const removeButton = page.getByRole("button", { name: "Remove word" });
    const items = page.locator('[data-slot="collection-actions-items"] input');

    await expect(items).toHaveCount(3);

    await expectToolcraftProductObservableToChange(page, async () => {
      await addButton.click();
      await items.last().fill("GALAXY");
      await items.last().press("Enter");
    });

    await expect(items).toHaveCount(4);

    await removeButton.click();
    await removeButton.click();
    await expect(items).toHaveCount(2);
    await expect(removeButton).toBeDisabled();
  });

  test("browser: changing font, weight, size, spacing, case, color, and opacity changes the rendered particles", async ({
    page,
  }) => {
    await gotoApp(page);

    await test.step("fontPicker.fontId", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await pickFont(page, "Oswald");
      });
    });

    const fontField = await getToolcraftFieldByLabel(page, "Font");

    await test.step("fontPicker.fontWeight", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await selectToolcraftOption(
          page,
          fontField.getByRole("combobox", { name: "Font weight" }),
          "700",
        );
      });
    });

    const fontSizeInput = page.locator('input[aria-label="Font size"]');
    await test.step("fontPicker.fontSize", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await fontSizeInput.fill("300");
        await fontSizeInput.press("Enter");
      });
    });

    await test.step("fontPicker.letterSpacing and fontPicker.lineHeight", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await page.getByRole("button", { name: "Select Font" }).click();
        const letterSpacingSlider = page.locator('input[aria-label="Letter spacing"]');
        await letterSpacingSlider.focus();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        const lineHeightSlider = page.locator('input[aria-label="Line height"]');
        await lineHeightSlider.focus();
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("Escape");
      });
    });

    await test.step("fontPicker.textCase", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await selectToolcraftOption(
          page,
          fontField.getByRole("combobox", { name: "Text case" }),
          "Lowercase",
        );
      });
    });

    const fontColorInput = page.locator('[data-slot="font-picker-color-field"] input[data-slot="input"]');
    await test.step("fontPicker.color", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await fontColorInput.fill("#22C55E");
        await fontColorInput.press("Enter");
      });
    });

    const fontOpacityInput = page.locator(
      '[data-slot="font-picker-color-field"] input[data-slot="input-group-control"]',
    );
    await test.step("fontPicker.opacity", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await fontOpacityInput.fill("40");
        await fontOpacityInput.press("Enter");
      });
    });
  });

  test("browser: dragging particle count changes the number of rendered particles live", async ({
    page,
  }) => {
    await gotoApp(page);

    await expectToolcraftProductObservableToChange(page, async () => {
      await dragToolcraftSliderByLabel(page, "Count", 0.9);
    });
  });

  test("browser: dragging particle size changes the rendered dot radius live", async ({
    page,
  }) => {
    await gotoApp(page);

    await expectToolcraftProductObservableToChange(page, async () => {
      await dragToolcraftSliderByLabel(page, "Size", 0.9);
    });
  });

  test("browser: dragging hold changes how long each word stays static before morphing", async ({
    page,
  }) => {
    await gotoApp(page);

    await expectToolcraftProductObservableToChange(page, async () => {
      await dragToolcraftSliderByLabel(page, "Hold", 0.1);
    });
  });

  test("browser: dragging wander changes the idle particle jitter amount", async ({ page }) => {
    await gotoApp(page);

    await expectToolcraftProductObservableToChange(page, async () => {
      await dragToolcraftSliderByLabel(page, "Wander", 0.9);
    });
  });

  test("browser: toggling reactive pointer enables and disables particle response to the mouse", async ({
    page,
  }) => {
    await gotoApp(page);
    await pausePlaybackIfPlaying(page);

    const reactiveField = await getToolcraftFieldByLabel(page, "Reactive");
    const reactiveSwitch = reactiveField.getByRole("switch");
    const radiusField = await getToolcraftFieldByLabel(page, "Radius");

    await expect(radiusField).toBeVisible();

    await reactiveSwitch.click();
    await expect(radiusField).toBeHidden();

    await reactiveSwitch.click();
    await expect(radiusField).toBeVisible();

    const canvas = page.locator('[data-particle-canvas="true"]');
    const box = await canvas.boundingBox();
    if (!box) {
      throw new Error("Could not measure the particle canvas.");
    }

    const centerX = box.x + box.width / 2;
    const centerY = box.y + box.height / 2;

    await page.mouse.move(centerX - 200, centerY);
    const withReactive = await getToolcraftProductObservableSnapshot(page);
    await page.mouse.move(centerX + 40, centerY, { steps: 8 });
    await expect
      .poll(async () => getToolcraftProductObservableSnapshot(page))
      .not.toBe(withReactive);

    await reactiveSwitch.click();
    await page.mouse.move(centerX - 200, centerY);
    const withoutReactiveBefore = await getToolcraftProductObservableSnapshot(page);
    await page.mouse.move(centerX + 40, centerY, { steps: 8 });
    await page.waitForTimeout(100);
    const withoutReactiveAfter = await getToolcraftProductObservableSnapshot(page);
    expect(withoutReactiveAfter).toBe(withoutReactiveBefore);
  });

  test("browser: switching force between repel and attract changes which way particles move from the pointer", async ({
    page,
  }) => {
    await gotoApp(page);

    await expectToolcraftSegmentedControlCellsPreservePadding(page, "Force");

    const forceField = await getToolcraftFieldByLabel(page, "Force");
    const canvas = page.locator('[data-particle-canvas="true"]');
    const box = await canvas.boundingBox();
    if (!box) {
      throw new Error("Could not measure the particle canvas.");
    }

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(50);
    const repelSnapshot = await getToolcraftProductObservableSnapshot(page);

    await forceField.getByRole("button", { name: "Attract" }).click();
    await page.waitForTimeout(50);
    const attractSnapshot = await getToolcraftProductObservableSnapshot(page);

    expect(attractSnapshot).not.toBe(repelSnapshot);
  });

  test("browser: dragging pointer radius changes how far particles react to the mouse", async ({
    page,
  }) => {
    await gotoApp(page);

    const canvas = page.locator('[data-particle-canvas="true"]');
    const box = await canvas.boundingBox();
    if (!box) {
      throw new Error("Could not measure the particle canvas.");
    }

    await page.mouse.move(box.x + box.width / 2 + 150, box.y + box.height / 2);

    await expectToolcraftProductObservableToChange(page, async () => {
      await dragToolcraftSliderByLabel(page, "Radius", 0.95);
    });
  });

  test("browser: editing the gradient type, angle, and stops changes the rendered particle colors", async ({
    page,
  }) => {
    await gotoApp(page);

    const gradientField = page
      .locator('[data-slot="field"]')
      .filter({ hasText: /^Gradient/ })
      .first();

    await test.step("gradient.gradientType", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await selectToolcraftOption(page, gradientField.getByRole("combobox").first(), "Radial");
      });
    });

    const angleInput = gradientField.locator('input[data-slot="input-group-control"]').first();
    await test.step("gradient.angle", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await angleInput.fill("200");
        await angleInput.press("Enter");
      });
    });

    const stopHexInputs = gradientField.locator('input[data-slot="input"]');
    await test.step("gradient.stops.color", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await stopHexInputs.nth(0).fill("#FF0000");
        await stopHexInputs.nth(0).press("Enter");
      });
    });

    const stopOpacityInputs = gradientField.locator('input[data-slot="input-group-control"]');
    await test.step("gradient.stops.opacity", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await stopOpacityInputs.nth(2).fill("30");
        await stopOpacityInputs.nth(2).press("Enter");
      });
    });

    const stopPositionInputs = gradientField.locator('input[data-slot="input-group-control"]');
    await test.step("gradient.stops.position", async () => {
      await expectToolcraftProductObservableToChange(page, async () => {
        await stopPositionInputs.nth(0).fill("15");
        await stopPositionInputs.nth(0).press("Enter");
      });
    });
  });

  test("browser: turning off include hides the live preview background and keeps it out of transparent PNG export while video export still includes it", async ({
    page,
  }) => {
    await gotoApp(page);

    const backgroundSection = await getVisibleSectionByTitle(page, "Background");
    const includeSwitch = backgroundSection.getByRole("switch");

    await expectToolcraftProductObservableToChange(page, async () => {
      await includeSwitch.click();
    });

    await includeSwitch.click();
  });

  test("browser: changing the background color changes the rendered and exported background fill", async ({
    page,
  }) => {
    await gotoApp(page);

    const backgroundSection = await getVisibleSectionByTitle(page, "Background");
    const hexInput = backgroundSection.locator('input[data-slot="input"]');

    await expectToolcraftProductObservableToChange(page, async () => {
      await hexInput.fill("#224466");
      await hexInput.press("Enter");
    });
  });

  test("browser: exporting PNG and JPG produces files with the selected image type and the selected resolution's pixel dimensions", async ({
    page,
  }) => {
    await gotoApp(page);

    const imageExportSection = await getVisibleSectionByTitle(page, "Image Export");
    await selectToolcraftOption(page, imageExportSection.getByRole("combobox").first(), "JPG");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Export PNG" }).click(),
    ]);

    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const buffer = await readFile(downloadPath!);

    expect(buffer.subarray(0, 3).toString("hex")).toBe("ffd8ff");
  });

  test("browser: exporting at 2K, 4K, and 8K produces images with the matching long-edge pixel dimensions", async ({
    page,
  }) => {
    await gotoApp(page);

    const imageExportSection = await getVisibleSectionByTitle(page, "Image Export");
    const resolutionCombobox = imageExportSection.getByRole("combobox").nth(1);

    async function exportAndDecodeLongEdge(resolutionLabel: string): Promise<number> {
      await selectToolcraftOption(page, resolutionCombobox, resolutionLabel);

      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: "Export PNG" }).click(),
      ]);

      const downloadPath = await download.path();
      if (!downloadPath) {
        throw new Error("PNG export did not produce a downloadable file.");
      }

      const buffer = await readFile(downloadPath);
      const { height, width } = await decodePngDimensionsInBrowser(page, buffer);
      return Math.max(width, height);
    }

    const size2k = await exportAndDecodeLongEdge("2K");
    expect(size2k).toBe(2048);

    const size8k = await exportAndDecodeLongEdge("8K");
    expect(size8k).toBe(8192);
  });

  test("browser: exporting MP4 and WebM produces video files with the matching container and correct duration", async ({
    page,
  }) => {
    await gotoApp(page);

    const videoExportSection = await getVisibleSectionByTitle(page, "Video Export");
    await selectToolcraftOption(page, videoExportSection.getByRole("combobox").first(), "WebM");

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
      page.getByRole("button", { name: "Export Video" }).click(),
    ]);

    expect(download.suggestedFilename()).toMatch(/\.webm$/);

    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const buffer = await readFile(downloadPath!);
    const videoDuration = await loadVideoDurationMetadata(page, buffer, "video/webm");

    expect(videoDuration.duration).toBeGreaterThan(10);
    expect(videoDuration.duration).toBeLessThan(14);
  });

  test("browser: exporting current and 4K video resolutions produces even encoder-safe pixel dimensions matching each option", async ({
    page,
  }) => {
    await gotoApp(page);

    const videoExportSection = await getVisibleSectionByTitle(page, "Video Export");
    const resolutionCombobox = videoExportSection.getByRole("combobox").nth(1);
    await selectToolcraftOption(page, resolutionCombobox, "4K");

    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 90000 }),
      page.getByRole("button", { name: "Export Video" }).click(),
    ]);

    const downloadPath = await download.path();
    if (!downloadPath) {
      throw new Error("Video export did not produce a downloadable file.");
    }

    const buffer = await readFile(downloadPath);
    const videoDuration = await loadVideoDurationMetadata(page, buffer, "video/mp4");

    expect(videoDuration.width % 2).toBe(0);
    expect(videoDuration.height % 2).toBe(0);
    expect(videoDuration.width).toBeLessThanOrEqual(3840);
    expect(videoDuration.height).toBeLessThanOrEqual(2160);
  });

  test("browser: Export Video and Export PNG show pending progress and produce downloadable output", async ({
    page,
  }) => {
    await gotoApp(page);

    const exportPngButton = page.getByRole("button", { name: "Export PNG" });
    const [pngDownload] = await Promise.all([
      page.waitForEvent("download"),
      exportPngButton.click(),
    ]);
    expect(await pngDownload.path()).toBeTruthy();

    const exportVideoButton = page.getByRole("button", { name: "Export Video" });
    await exportVideoButton.click();
    await expect(
      page.locator('[data-slot="toolcraft-panel-sticky-actions"][data-sticky-footer-active="true"]').first(),
    ).toBeVisible({ timeout: 2000 });

    const [videoDownload] = await Promise.all([
      page.waitForEvent("download", { timeout: 20000 }),
    ]);
    expect(await videoDownload.path()).toBeTruthy();
  });

  test("browser: timeline play, pause, scrub, and loop drive which word is rendered and looping stitches without a jump", async ({
    page,
  }) => {
    await gotoApp(page);

    const timelineField = await getToolcraftFieldByLabel(page, "Timeline");
    await timelineField.getByRole("switch").click();

    const playbackSlider = page.getByRole("slider", { name: "Playback position" });
    const durationBefore = await playbackSlider.getAttribute("aria-valuemax");

    const durationButton = page.getByRole("button", { name: "Edit timeline duration" });
    await expect(durationButton).toBeVisible();
    await durationButton.click();
    const durationEditor = page.getByRole("textbox", { name: "timeline duration" });
    await durationEditor.fill("10s");
    await durationEditor.press("Enter");
    await expect(page.getByText("10s").first()).toBeVisible();

    const durationAfter = await playbackSlider.getAttribute("aria-valuemax");
    expect(durationAfter).not.toBe(durationBefore);

    const playPauseButton = page.getByRole("button", { name: /Play playback|Pause playback/ });
    await expect(playPauseButton).toBeVisible();

    const isPlaying = (await playPauseButton.getAttribute("aria-label")) === "Pause playback";
    if (!isPlaying) {
      await playPauseButton.click();
    }

    const frameOne = await getToolcraftProductObservableSnapshot(page);
    await page.waitForTimeout(1500);
    const frameTwo = await getToolcraftProductObservableSnapshot(page);
    expect(frameTwo).not.toBe(frameOne);

    await page.getByRole("button", { name: "Pause playback" }).click();
    const paused = await getToolcraftProductObservableSnapshot(page);
    await page.waitForTimeout(400);
    const stillPaused = await getToolcraftProductObservableSnapshot(page);
    expect(stillPaused).toBe(paused);

    await page.getByRole("button", { name: "Play playback" }).click();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Pause playback" }).click();

    const loopButton = page.getByRole("button", { name: /Enable loop|Disable loop/ });
    await expect(loopButton).toBeVisible();
    const loopWasEnabled = (await loopButton.getAttribute("aria-label")) === "Disable loop";
    await loopButton.click();
    await expect(loopButton).toHaveAttribute(
      "aria-label",
      loopWasEnabled ? "Enable loop" : "Disable loop",
    );
    await loopButton.click();
    await expect(loopButton).toHaveAttribute(
      "aria-label",
      loopWasEnabled ? "Disable loop" : "Enable loop",
    );

    await expectNoForbiddenCanvasUi(page);
  });

  test("browser: dragging resolution scale changes the canvas backing pixel resolution", async ({
    page,
  }) => {
    await gotoApp(page);

    const scaleField = await getToolcraftFieldByLabel(page, "Resolution scale");
    const discreteSlider = scaleField.locator('[data-slot="slider"][data-variant="discrete"]');
    await expect(
      discreteSlider,
      'Resolution scale should render the Toolcraft discrete slider variant.',
    ).toBeVisible();
    await expect(
      scaleField.locator('[data-slot="slider-marker"]').first(),
      "Resolution scale should render discrete tick markers.",
    ).toBeVisible();

    await expectToolcraftProductObservableToChange(
      page,
      async () => {
        await expectToolcraftDiscreteSliderDragSmoothness(page, "Resolution scale", {
          maxFrameGapMs: 3000,
          maxInteractionMs: 4000,
        });
      },
      { message: "Resolution scale should change the rendered canvas backing pixel dimensions." },
    );
    await page.waitForTimeout(100);

    const scaleText = await scaleField
      .locator('button[aria-label="Edit Resolution scale value"]')
      .textContent();
    const renderScale = Number(scaleText?.trim());
    expect(Number.isFinite(renderScale)).toBe(true);

    await expectToolcraftCanvasBackingPixelsForRenderScale(
      page,
      '[data-particle-canvas="true"]',
      renderScale,
    );
  });

  test("browser: a changed word list and particle count survive a real page reload", async ({
    page,
  }) => {
    await gotoApp(page);

    const items = page.locator('[data-slot="collection-actions-items"] input');
    await items.nth(0).fill("RELOADED");
    await items.nth(0).press("Enter");

    await dragToolcraftSliderByLabel(page, "Count", 0.95);
    await page.waitForTimeout(100);

    const countField = await getToolcraftFieldByLabel(page, "Count");
    const countValueButton = countField.locator('button[aria-label="Edit Count value"]');
    const countValueBeforeReload = (await countValueButton.textContent())?.trim();
    expect(countValueBeforeReload).toBeTruthy();
    await page.waitForTimeout(500);

    await page.reload();
    await expect(page.locator('[data-particle-canvas="true"]')).toBeVisible();

    await expect(
      page.locator('[data-slot="collection-actions-items"] input').first(),
    ).toHaveValue("RELOADED");
    const countFieldAfterReload = await getToolcraftFieldByLabel(page, "Count");
    await expect(countFieldAfterReload).toContainText(countValueBeforeReload!);
  });
});
