import { getFontPickerFontById } from "@/toolcraft/ui/components/controls/font-picker/font-catalog";
import { ensureFontPickerPreviewLoaded } from "@/toolcraft/ui/components/controls/font-picker/font-preview-loader";

export type ParticleFontValue = {
  color?: string;
  fontId: string;
  fontSize?: number;
  fontWeight?: string;
  letterSpacing?: "tight" | "tighter" | "normal" | "wide" | "wider" | "widest";
  lineHeight?: "loose" | "none" | "normal" | "relaxed" | "snug" | "tight";
  opacity?: number;
  textCase?: "capitalize" | "lowercase" | "original" | "titleCase" | "uppercase";
};

export type ParticleGradientStop = {
  color: string;
  opacity?: number;
  position: string;
};

export type ParticleGradientValue = {
  angle: number;
  gradientType: "angular" | "diamond" | "linear" | "radial";
  stops: ParticleGradientStop[];
};

export type ParticleCanvasSize = {
  height: number;
  width: number;
};

export type ParticleSceneParams = {
  backgroundHex: string;
  canvasSize: ParticleCanvasSize;
  font: ParticleFontValue;
  gradient: ParticleGradientValue;
  holdPercent: number;
  includeBackground: boolean;
  particleCount: number;
  particleSizePx: number;
  pointerEnabled: boolean;
  pointerMode: "attract" | "repel";
  pointerRadiusPx: number;
  wanderPercent: number;
  words: readonly string[];
};

const letterSpacingEm: Record<NonNullable<ParticleFontValue["letterSpacing"]>, number> = {
  normal: 0,
  tight: -0.025,
  tighter: -0.05,
  wide: 0.025,
  wider: 0.05,
  widest: 0.1,
};

const lineHeightMultiplier: Record<NonNullable<ParticleFontValue["lineHeight"]>, number> = {
  loose: 2,
  none: 1,
  normal: 1.5,
  relaxed: 1.625,
  snug: 1.375,
  tight: 1.25,
};

const POINTER_FORCE_PX = 78;
const WANDER_BASE_PX = 26;
const SAMPLE_STRIDE_PX = 2;
const MIN_SAMPLE_STRIDE_PX = 1;

function applyTextCase(
  value: string,
  textCase: ParticleFontValue["textCase"],
): string {
  switch (textCase) {
    case "uppercase":
      return value.toUpperCase();
    case "lowercase":
      return value.toLowerCase();
    case "capitalize":
      return value.replace(/\b\w/g, (letter) => letter.toUpperCase());
    case "titleCase":
      return value
        .split(/\s+/)
        .map((word) => (word ? word[0]!.toUpperCase() + word.slice(1).toLowerCase() : word))
        .join(" ");
    default:
      return value;
  }
}

function clampHex(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = clampHex(hex, "#ffffff").slice(1);
  return [
    Number.parseInt(normalized.slice(0, 2), 16),
    Number.parseInt(normalized.slice(2, 4), 16),
    Number.parseInt(normalized.slice(4, 6), 16),
  ];
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function parseStopPositionRatio(position: string): number {
  const parsed = Number.parseFloat(position);
  return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed / 100)) : 0;
}

function getGradientAxisT(
  gradient: ParticleGradientValue,
  nx: number,
  ny: number,
): number {
  const dx = nx - 0.5;
  const dy = ny - 0.5;

  switch (gradient.gradientType) {
    case "radial": {
      const distance = Math.hypot(dx, dy);
      return Math.min(1, distance / 0.7071);
    }
    case "angular": {
      const angle = Math.atan2(dy, dx) + Math.PI;
      return angle / (Math.PI * 2);
    }
    case "diamond": {
      const manhattan = Math.abs(dx) + Math.abs(dy);
      return Math.min(1, manhattan / 1);
    }
    default: {
      const angleRad = ((gradient.angle - 90) * Math.PI) / 180;
      const dirX = Math.cos(angleRad);
      const dirY = Math.sin(angleRad);
      const projected = dx * dirX + dy * dirY;
      return Math.min(1, Math.max(0, projected + 0.5));
    }
  }
}

export function sampleGradientColor(
  gradient: ParticleGradientValue,
  nx: number,
  ny: number,
): { alpha: number; rgb: [number, number, number] } {
  const stops = [...gradient.stops]
    .map((stop) => ({
      alpha: Math.min(100, Math.max(0, stop.opacity ?? 100)) / 100,
      position: parseStopPositionRatio(stop.position),
      rgb: hexToRgb(stop.color),
    }))
    .sort((left, right) => left.position - right.position);

  if (stops.length === 0) {
    return { alpha: 1, rgb: [255, 255, 255] };
  }

  const t = getGradientAxisT(gradient, nx, ny);
  const first = stops[0]!;

  if (t <= first.position) {
    return { alpha: first.alpha, rgb: first.rgb };
  }

  const last = stops[stops.length - 1]!;

  if (t >= last.position) {
    return { alpha: last.alpha, rgb: last.rgb };
  }

  for (let index = 0; index < stops.length - 1; index += 1) {
    const from = stops[index]!;
    const to = stops[index + 1]!;

    if (t >= from.position && t <= to.position) {
      const span = to.position - from.position || 1;
      const localT = (t - from.position) / span;

      return {
        alpha: from.alpha + (to.alpha - from.alpha) * localT,
        rgb: mixRgb(from.rgb, to.rgb, localT),
      };
    }
  }

  return { alpha: last.alpha, rgb: last.rgb };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export type ParticleTimelinePhase = {
  currentIndex: number;
  morphT: number;
  nextIndex: number;
};

export function getTimelinePhase(
  loopProgress: number,
  wordCount: number,
  holdPercent: number,
): ParticleTimelinePhase {
  if (wordCount <= 0) {
    return { currentIndex: 0, morphT: 0, nextIndex: 0 };
  }

  const segmentLength = 1 / wordCount;
  const rawIndex = Math.floor(loopProgress / segmentLength);
  const currentIndex = Math.min(wordCount - 1, Math.max(0, rawIndex));
  const localT = (loopProgress - currentIndex * segmentLength) / segmentLength;
  const holdRatio = Math.min(0.9, Math.max(0.1, holdPercent / 100));
  const morphT =
    localT <= holdRatio ? 0 : easeInOutCubic((localT - holdRatio) / (1 - holdRatio));
  const nextIndex = (currentIndex + 1) % wordCount;

  return { currentIndex, morphT, nextIndex };
}

function buildFontString(font: ParticleFontValue, sizePx: number): string {
  const entry = getFontPickerFontById(font.fontId);
  const family = entry?.family ?? "sans-serif";
  const weight = font.fontWeight ?? "400";

  return `${weight} ${sizePx}px "${family}"`;
}

type GlyphLayout = {
  lineHeightPx: number;
  lines: string[];
  maxLineWidth: number;
};

function measureLayout(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  fontSizePx: number,
  letterSpacingPx: number,
  lineHeightToken: NonNullable<ParticleFontValue["lineHeight"]>,
): GlyphLayout {
  let maxLineWidth = 0;

  for (const line of lines) {
    let width = 0;

    for (const character of line) {
      width += ctx.measureText(character).width + letterSpacingPx;
    }

    maxLineWidth = Math.max(maxLineWidth, Math.max(0, width - letterSpacingPx));
  }

  return {
    lineHeightPx: fontSizePx * lineHeightMultiplier[lineHeightToken],
    lines,
    maxLineWidth,
  };
}

function drawGlyphMask(
  ctx: CanvasRenderingContext2D,
  word: string,
  font: ParticleFontValue,
  canvasSize: ParticleCanvasSize,
): void {
  const lines = word.split(/\s+/).filter(Boolean);
  const safeLines = lines.length > 0 ? lines : [word || " "];
  const baseFontSizePx = Math.max(8, font.fontSize ?? 220);
  const letterSpacingToken = font.letterSpacing ?? "normal";
  const lineHeightToken = font.lineHeight ?? "normal";

  ctx.clearRect(0, 0, canvasSize.width, canvasSize.height);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";

  ctx.font = buildFontString(font, baseFontSizePx);
  const baseLetterSpacingPx = letterSpacingEm[letterSpacingToken] * baseFontSizePx;
  const baseLayout = measureLayout(
    ctx,
    safeLines,
    baseFontSizePx,
    baseLetterSpacingPx,
    lineHeightToken,
  );
  const totalHeight = baseLayout.lines.length * baseLayout.lineHeightPx;

  const fitScaleWidth =
    baseLayout.maxLineWidth > 0
      ? (canvasSize.width * 0.86) / baseLayout.maxLineWidth
      : 1;
  const fitScaleHeight = totalHeight > 0 ? (canvasSize.height * 0.7) / totalHeight : 1;
  const fitScale = Math.max(0.02, Math.min(1, fitScaleWidth, fitScaleHeight));

  const fontSizePx = baseFontSizePx * fitScale;
  const letterSpacingPx = baseLetterSpacingPx * fitScale;
  ctx.font = buildFontString(font, fontSizePx);
  const layout = measureLayout(ctx, safeLines, fontSizePx, letterSpacingPx, lineHeightToken);
  const blockHeight = layout.lines.length * layout.lineHeightPx;
  const startY = canvasSize.height / 2 - blockHeight / 2 + layout.lineHeightPx / 2;

  layout.lines.forEach((line, lineIndex) => {
    let lineWidth = 0;

    for (const character of line) {
      lineWidth += ctx.measureText(character).width + letterSpacingPx;
    }

    lineWidth = Math.max(0, lineWidth - letterSpacingPx);

    let cursorX = canvasSize.width / 2 - lineWidth / 2;
    const y = startY + lineIndex * layout.lineHeightPx;

    for (const character of line) {
      ctx.fillText(character, cursorX, y);
      cursorX += ctx.measureText(character).width + letterSpacingPx;
    }
  });
}

function samplePointsFromMask(
  ctx: CanvasRenderingContext2D,
  canvasSize: ParticleCanvasSize,
  desiredCount: number,
): Float32Array {
  let stride = SAMPLE_STRIDE_PX;
  let candidates: number[] = [];

  while (stride >= MIN_SAMPLE_STRIDE_PX) {
    const imageData = ctx.getImageData(0, 0, canvasSize.width, canvasSize.height);
    candidates = [];

    for (let y = 0; y < canvasSize.height; y += stride) {
      for (let x = 0; x < canvasSize.width; x += stride) {
        const alphaIndex = (y * canvasSize.width + x) * 4 + 3;

        if (imageData.data[alphaIndex]! > 128) {
          candidates.push(x, y);
        }
      }
    }

    if (candidates.length / 2 >= desiredCount || stride === MIN_SAMPLE_STRIDE_PX) {
      break;
    }

    stride = Math.max(MIN_SAMPLE_STRIDE_PX, Math.floor(stride / 2));
  }

  const candidateCount = candidates.length / 2;

  if (candidateCount === 0) {
    const targets = new Float32Array(desiredCount * 2);
    for (let index = 0; index < desiredCount; index += 1) {
      targets[index * 2] = canvasSize.width / 2;
      targets[index * 2 + 1] = canvasSize.height / 2;
    }
    return targets;
  }

  const order = Array.from({ length: candidateCount }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const temp = order[index]!;
    order[index] = order[swapIndex]!;
    order[swapIndex] = temp;
  }

  const targets = new Float32Array(desiredCount * 2);

  for (let index = 0; index < desiredCount; index += 1) {
    const candidateIndex = order[index % candidateCount]!;
    targets[index * 2] = candidates[candidateIndex * 2]!;
    targets[index * 2 + 1] = candidates[candidateIndex * 2 + 1]!;
  }

  return targets;
}

let sharedGlyphCanvas: HTMLCanvasElement | null = null;

function getGlyphCanvas(canvasSize: ParticleCanvasSize): HTMLCanvasElement {
  if (!sharedGlyphCanvas) {
    sharedGlyphCanvas = document.createElement("canvas");
  }

  if (
    sharedGlyphCanvas.width !== canvasSize.width ||
    sharedGlyphCanvas.height !== canvasSize.height
  ) {
    sharedGlyphCanvas.width = canvasSize.width;
    sharedGlyphCanvas.height = canvasSize.height;
  }

  return sharedGlyphCanvas;
}

export async function ensureParticleFontLoaded(font: ParticleFontValue): Promise<void> {
  if (typeof document === "undefined") {
    return;
  }

  const entry = getFontPickerFontById(font.fontId);

  if (!entry) {
    return;
  }

  await ensureFontPickerPreviewLoaded(entry);

  const fontsApi = (document as Document & { fonts?: FontFaceSet }).fonts;

  if (fontsApi?.load) {
    const sizePx = Math.max(8, font.fontSize ?? 220);
    try {
      await fontsApi.load(buildFontString(font, sizePx));
    } catch {
      // Preview stylesheet already requested the family; rendering proceeds with fallback metrics.
    }
  }
}

export function buildWordTargets(
  word: string,
  font: ParticleFontValue,
  canvasSize: ParticleCanvasSize,
  particleCount: number,
): Float32Array {
  const transformed = applyTextCase(word.trim() || "WORD", font.textCase);
  const canvas = getGlyphCanvas(canvasSize);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!ctx) {
    return new Float32Array(particleCount * 2);
  }

  drawGlyphMask(ctx, transformed, font, canvasSize);
  return samplePointsFromMask(ctx, canvasSize, particleCount);
}

export type ParticleFieldStaticState = {
  colorSeed: Float32Array;
  wanderFreq: Float32Array;
  wanderPhase: Float32Array;
};

export function createParticleFieldStaticState(count: number): ParticleFieldStaticState {
  const wanderPhase = new Float32Array(count);
  const wanderFreq = new Float32Array(count);
  const colorSeed = new Float32Array(count);

  for (let index = 0; index < count; index += 1) {
    wanderPhase[index] = Math.random() * Math.PI * 2;
    wanderFreq[index] = 0.4 + Math.random() * 0.5;
    colorSeed[index] = Math.random();
  }

  return { colorSeed, wanderFreq, wanderPhase };
}

export type ParticlePointer = {
  x: number;
  y: number;
} | null;

export type ComputedParticleFrame = {
  backgroundColor: [number, number, number, number] | null;
  colors: Float32Array;
  particleCount: number;
  pointSizePx: number;
  positions: Float32Array;
};

/**
 * Pure per-frame particle math: no canvas/GL dependency. Positions/colors are written into
 * flat typed arrays (2 floats/particle for position, 4 floats/particle for RGBA 0-1) so the
 * caller can upload them straight into a GPU buffer without an intermediate per-particle object.
 */
export function computeParticleFrame({
  currentTargets,
  durationSeconds,
  loopTimeSeconds,
  nextTargets,
  params,
  pointer,
  staticState,
}: {
  currentTargets: Float32Array;
  durationSeconds: number;
  loopTimeSeconds: number;
  nextTargets: Float32Array;
  params: ParticleSceneParams;
  pointer: ParticlePointer;
  staticState: ParticleFieldStaticState;
}): ComputedParticleFrame {
  const { canvasSize } = params;
  const wordCount = params.words.length;
  const loopProgress = durationSeconds > 0 ? loopTimeSeconds / durationSeconds : 0;
  const phase = getTimelinePhase(loopProgress, wordCount, params.holdPercent);
  const morphT = phase.morphT;
  const wanderAmount = (params.wanderPercent / 100) * WANDER_BASE_PX;
  const fontColorRgb = hexToRgb(params.font.color ?? "#FFFFFF");
  const alphaMultiplier = Math.min(100, Math.max(0, params.font.opacity ?? 100)) / 100;
  const positions = new Float32Array(params.particleCount * 2);
  const colors = new Float32Array(params.particleCount * 4);

  for (let index = 0; index < params.particleCount; index += 1) {
    const fromX = currentTargets[index * 2] ?? canvasSize.width / 2;
    const fromY = currentTargets[index * 2 + 1] ?? canvasSize.height / 2;
    const toX = nextTargets[index * 2] ?? fromX;
    const toY = nextTargets[index * 2 + 1] ?? fromY;

    const baseX = fromX + (toX - fromX) * morphT;
    const baseY = fromY + (toY - fromY) * morphT;

    const wanderPhase = staticState.wanderPhase[index] ?? 0;
    const wanderFreq = staticState.wanderFreq[index] ?? 0.6;
    const wanderX = Math.sin(loopTimeSeconds * wanderFreq + wanderPhase) * wanderAmount;
    const wanderY = Math.cos(loopTimeSeconds * wanderFreq * 0.85 + wanderPhase) * wanderAmount;

    let offsetX = 0;
    let offsetY = 0;

    if (params.pointerEnabled && pointer) {
      const dx = baseX + wanderX - pointer.x;
      const dy = baseY + wanderY - pointer.y;
      const distance = Math.hypot(dx, dy);

      if (distance < params.pointerRadiusPx && distance > 0.001) {
        const falloff = 1 - distance / params.pointerRadiusPx;
        const magnitude =
          falloff * falloff * POINTER_FORCE_PX * (params.pointerMode === "attract" ? -1 : 1);
        offsetX = (dx / distance) * magnitude;
        offsetY = (dy / distance) * magnitude;
      }
    }

    const finalX = baseX + wanderX + offsetX;
    const finalY = baseY + wanderY + offsetY;

    const nx = Math.min(1, Math.max(0, finalX / canvasSize.width));
    const ny = Math.min(1, Math.max(0, finalY / canvasSize.height));
    const gradientSample = sampleGradientColor(params.gradient, nx, ny);
    const tinted = mixRgb(gradientSample.rgb, fontColorRgb, 0.3);

    positions[index * 2] = finalX;
    positions[index * 2 + 1] = finalY;
    colors[index * 4] = tinted[0] / 255;
    colors[index * 4 + 1] = tinted[1] / 255;
    colors[index * 4 + 2] = tinted[2] / 255;
    colors[index * 4 + 3] = Math.min(1, Math.max(0, gradientSample.alpha * alphaMultiplier));
  }

  const backgroundRgb = hexToRgb(clampHex(params.backgroundHex, "#05060a"));

  return {
    backgroundColor: params.includeBackground
      ? [backgroundRgb[0] / 255, backgroundRgb[1] / 255, backgroundRgb[2] / 255, 1]
      : null,
    colors,
    particleCount: params.particleCount,
    pointSizePx: Math.max(0.5, params.particleSizePx),
    positions,
  };
}
