import { shouldIncludeToolcraftPreviewBackground, type ToolcraftState } from "@/toolcraft/runtime";

import type { ParticleFontValue, ParticleGradientValue, ParticleSceneParams } from "./particle-engine";

export function getFontValue(value: unknown): ParticleFontValue {
  const raw = (value ?? {}) as Partial<ParticleFontValue>;

  return {
    color: raw.color ?? "#FFFFFF",
    fontId: raw.fontId ?? "anton",
    fontSize: typeof raw.fontSize === "number" ? raw.fontSize : 220,
    fontWeight: raw.fontWeight ?? "400",
    letterSpacing: raw.letterSpacing ?? "normal",
    lineHeight: raw.lineHeight ?? "normal",
    opacity: typeof raw.opacity === "number" ? raw.opacity : 100,
    textCase: raw.textCase ?? "uppercase",
  };
}

export function getGradientValue(value: unknown): ParticleGradientValue {
  const raw = (value ?? {}) as Partial<ParticleGradientValue>;

  return {
    angle: typeof raw.angle === "number" ? raw.angle : 90,
    gradientType: raw.gradientType ?? "linear",
    stops:
      Array.isArray(raw.stops) && raw.stops.length > 0
        ? raw.stops
        : [
            { color: "#7C3AED", opacity: 100, position: "0%" },
            { color: "#22D3EE", opacity: 100, position: "100%" },
          ],
  };
}

export function getWordList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return ["TOOLCRAFT", "PARTICLE", "MOTION"];
  }

  const words = value.filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0,
  );

  return words.length > 0 ? words : ["WORD"];
}

export function getNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function getBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function getHex(value: unknown, fallback: string): string {
  if (typeof value === "object" && value !== null && "hex" in value) {
    const hex = (value as { hex?: unknown }).hex;
    return typeof hex === "string" ? hex : fallback;
  }

  return fallback;
}

export function buildTargetCacheKey(font: ParticleFontValue, particleCount: number): string {
  return [
    font.fontId,
    font.fontWeight,
    font.fontSize,
    font.letterSpacing,
    font.lineHeight,
    font.textCase,
    particleCount,
  ].join("|");
}

export function getParticleSceneParams(
  state: ToolcraftState,
  canvasSizeOverride?: { height: number; width: number },
): ParticleSceneParams {
  const canvasSize = canvasSizeOverride ?? {
    height: state.canvas.size.height,
    width: state.canvas.size.width,
  };

  return {
    backgroundHex: getHex(state.values["appearance.background"], "#05060A"),
    canvasSize,
    font: getFontValue(state.values["text.font"]),
    gradient: getGradientValue(state.values["color.gradient"]),
    holdPercent: getNumber(state.values["motion.hold"], 55),
    includeBackground: shouldIncludeToolcraftPreviewBackground({ state }),
    particleCount: Math.round(getNumber(state.values["particles.count"], 1600)),
    particleSizePx: getNumber(state.values["particles.size"], 2.4),
    pointerEnabled: getBoolean(state.values["pointer.enabled"], true),
    pointerMode: state.values["pointer.mode"] === "attract" ? "attract" : "repel",
    pointerRadiusPx: getNumber(state.values["pointer.radius"], 220),
    wanderPercent: getNumber(state.values["motion.wander"], 35),
    words: getWordList(state.values["words.list"]),
  };
}
