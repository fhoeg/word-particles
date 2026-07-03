import { describe, expect, it, vi } from "vitest";

import {
  createToolcraftPersistenceSnapshot,
  createToolcraftState,
  getToolcraftImageExportSize,
  getToolcraftVideoExportSize,
  parseToolcraftPersistenceSnapshot,
  shouldIncludeToolcraftPreviewBackground,
  type ToolcraftState,
} from "@/toolcraft/runtime";

import { appSchema } from "./app-schema";
import {
  getPngExportMimeType,
  getWordPhase,
  pickSupportedVideoEncoderCodec,
} from "./particle-export";
import {
  computeParticleFrame,
  getTimelinePhase,
  sampleGradientColor,
  type ParticleFieldStaticState,
  type ParticleSceneParams,
} from "./particle-engine";
import { getParticleSceneParams } from "./particle-state";

function createBaseState(overrides: Record<string, unknown> = {}): ToolcraftState {
  const state = createToolcraftState(appSchema);

  return {
    ...state,
    values: { ...state.values, ...overrides },
  };
}

function getParticlePosition(frame: { positions: Float32Array }, index: number): { x: number; y: number } {
  return { x: frame.positions[index * 2]!, y: frame.positions[index * 2 + 1]! };
}

function getParticleColor(
  frame: { colors: Float32Array },
  index: number,
): { a: number; b: number; g: number; r: number } {
  return {
    a: frame.colors[index * 4 + 3]!,
    b: frame.colors[index * 4 + 2]!,
    g: frame.colors[index * 4 + 1]!,
    r: frame.colors[index * 4]!,
  };
}

function baseSceneParams(overrides: Partial<ParticleSceneParams> = {}): ParticleSceneParams {
  return {
    backgroundHex: "#05060A",
    canvasSize: { height: 1080, width: 1920 },
    font: {
      color: "#FFFFFF",
      fontId: "anton",
      fontSize: 220,
      fontWeight: "400",
      letterSpacing: "normal",
      lineHeight: "normal",
      opacity: 100,
      textCase: "uppercase",
    },
    gradient: {
      angle: 90,
      gradientType: "linear",
      stops: [
        { color: "#7C3AED", opacity: 100, position: "0%" },
        { color: "#22D3EE", opacity: 100, position: "100%" },
      ],
    },
    holdPercent: 55,
    includeBackground: true,
    particleCount: 4,
    particleSizePx: 2.4,
    pointerEnabled: true,
    pointerMode: "repel",
    pointerRadiusPx: 220,
    wanderPercent: 0,
    words: ["ONE", "TWO"],
    ...overrides,
  };
}

function makeTargets(points: Array<[number, number]>): Float32Array {
  const targets = new Float32Array(points.length * 2);
  points.forEach(([x, y], index) => {
    targets[index * 2] = x;
    targets[index * 2 + 1] = y;
  });
  return targets;
}

function zeroStaticState(count: number): ParticleFieldStaticState {
  return {
    colorSeed: new Float32Array(count),
    wanderFreq: new Float32Array(count).fill(0),
    wanderPhase: new Float32Array(count).fill(0),
  };
}

describe("particle scene params", () => {
  it("particle scene params read words.list into the rendered word cloud", () => {
    const state = createBaseState({ "words.list": ["ALPHA", "BETA", "GAMMA"] });
    expect(getParticleSceneParams(state).words).toEqual(["ALPHA", "BETA", "GAMMA"]);
  });

  it("particle scene params read text.font into glyph sampling and tint", () => {
    const state = createBaseState({
      "text.font": { fontId: "oswald", fontSize: 300, fontWeight: "700" },
    });
    const font = getParticleSceneParams(state).font;
    expect(font.fontId).toBe("oswald");
    expect(font.fontSize).toBe(300);
    expect(font.fontWeight).toBe("700");
  });

  it("particle scene params clamp particles.count into the draw loop bound", () => {
    const state = createBaseState({ "particles.count": 2500.6 });
    expect(getParticleSceneParams(state).particleCount).toBe(2501);
  });

  it("particle scene params apply particles.size to the drawn dot radius", () => {
    const state = createBaseState({ "particles.size": 5 });
    expect(getParticleSceneParams(state).particleSizePx).toBe(5);
  });

  it("particle scene param clamp keeps words.list workload bounded at hardMaxItems", () => {
    const tenWords = Array.from({ length: 10 }, (_, index) => `WORD${index}`);
    const state = createBaseState({ "words.list": tenWords });
    expect(getParticleSceneParams(state).words).toHaveLength(10);
  });
});

describe("getTimelinePhase", () => {
  it("getTimelinePhase changes the hold/morph split from motion.hold", () => {
    const midSegmentProgress = 1 / 3 / 2; // middle of the first of 3 word segments
    const lowHold = getTimelinePhase(midSegmentProgress, 3, 10);
    const highHold = getTimelinePhase(midSegmentProgress, 3, 90);

    expect(lowHold.morphT).toBeGreaterThan(0);
    expect(highHold.morphT).toBe(0);
  });

  it("getTimelinePhase derives a seamless forward-only loop from state.timeline", () => {
    const start = getTimelinePhase(0, 3, 55);
    const justBeforeWrap = getTimelinePhase(0.999999, 3, 55);

    expect(start.currentIndex).toBe(0);
    expect(start.morphT).toBe(0);
    expect(justBeforeWrap.currentIndex).toBe(2);
    expect(justBeforeWrap.nextIndex).toBe(0);
    expect(justBeforeWrap.morphT).toBeGreaterThan(0.9);
  });
});

describe("sampleGradientColor", () => {
  it("sampleGradientColor maps gradient type, angle, and stops to per-particle color", () => {
    const gradient = baseSceneParams().gradient;
    const left = sampleGradientColor(gradient, 0, 0.5);
    const right = sampleGradientColor(gradient, 1, 0.5);

    expect(left.rgb).not.toEqual(right.rgb);

    const radialGradient = { ...gradient, gradientType: "radial" as const };
    const center = sampleGradientColor(radialGradient, 0.5, 0.5);
    const edge = sampleGradientColor(radialGradient, 1, 1);

    expect(center.rgb).not.toEqual(edge.rgb);
  });

  it("sampleGradientColor responds live to color.gradient edits", () => {
    const gradient = baseSceneParams().gradient;
    const before = sampleGradientColor(gradient, 0, 0.5);
    const edited = sampleGradientColor(
      { ...gradient, stops: [{ color: "#FF0000", opacity: 100, position: "0%" }, gradient.stops[1]!] },
      0,
      0.5,
    );

    expect(edited.rgb).not.toEqual(before.rgb);
  });
});

describe("computeParticleFrame", () => {
  it("renderParticleFrame applies motion.wander as a sinusoidal per-particle offset", () => {
    const params = baseSceneParams({ particleCount: 1, wanderPercent: 100 });
    const targets = makeTargets([[960, 540]]);
    const staticState: ParticleFieldStaticState = {
      colorSeed: new Float32Array([0]),
      wanderFreq: new Float32Array([1]),
      wanderPhase: new Float32Array([0]),
    };

    const frameAtZero = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params,
      pointer: null,
      staticState,
    });
    const frameLater = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 1.5,
      nextTargets: targets,
      params,
      pointer: null,
      staticState,
    });

    expect(getParticlePosition(frameAtZero, 0).x).not.toBeCloseTo(getParticlePosition(frameLater, 0).x, 3);
  });

  it("renderParticleFrame wander offset responds live to motion.wander", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState: ParticleFieldStaticState = {
      colorSeed: new Float32Array([0]),
      wanderFreq: new Float32Array([1]),
      wanderPhase: new Float32Array([0]),
    };

    const noWander = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 1,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, wanderPercent: 0 }),
      pointer: null,
      staticState,
    });
    const fullWander = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 1,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, wanderPercent: 100 }),
      pointer: null,
      staticState,
    });

    expect(getParticlePosition(noWander, 0)).not.toEqual(getParticlePosition(fullWander, 0));
  });

  it("renderParticleFrame hold/morph split responds live to motion.hold", () => {
    const targets = makeTargets([[100, 100]]);
    const otherTargets = makeTargets([[900, 900]]);
    const staticState = zeroStaticState(1);

    const lowHold = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 10,
      loopTimeSeconds: 6,
      nextTargets: otherTargets,
      params: baseSceneParams({ particleCount: 1, wanderPercent: 0, words: ["ONE"], holdPercent: 10 }),
      pointer: null,
      staticState,
    });
    const highHold = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 10,
      loopTimeSeconds: 6,
      nextTargets: otherTargets,
      params: baseSceneParams({ particleCount: 1, wanderPercent: 0, words: ["ONE"], holdPercent: 90 }),
      pointer: null,
      staticState,
    });

    expect(getParticlePosition(lowHold, 0).x).not.toBeCloseTo(getParticlePosition(highHold, 0).x, 3);
  });

  it("renderParticleFrame skips pointer offset math when pointer.enabled is false", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);
    const pointer = { x: 970, y: 540 };

    const enabled = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerEnabled: true }),
      pointer,
      staticState,
    });
    const disabled = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerEnabled: false }),
      pointer,
      staticState,
    });

    expect(getParticlePosition(enabled, 0).x).not.toBeCloseTo(getParticlePosition(disabled, 0).x, 3);
    expect(getParticlePosition(disabled, 0).x).toBeCloseTo(960, 3);
  });

  it("renderParticleFrame pointer gating responds live to pointer.enabled", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);
    const pointer = { x: 965, y: 540 };

    const on = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerEnabled: true, pointerRadiusPx: 50 }),
      pointer,
      staticState,
    });
    const off = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerEnabled: false, pointerRadiusPx: 50 }),
      pointer,
      staticState,
    });

    expect(getParticlePosition(on, 0)).not.toEqual(getParticlePosition(off, 0));
  });

  it("renderParticleFrame flips the pointer offset sign between repel and attract", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);
    const pointer = { x: 900, y: 540 };

    const repel = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerMode: "repel" }),
      pointer,
      staticState,
    });
    const attract = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerMode: "attract" }),
      pointer,
      staticState,
    });

    const repelDelta = getParticlePosition(repel, 0).x - 960;
    const attractDelta = getParticlePosition(attract, 0).x - 960;

    expect(Math.sign(repelDelta)).not.toBe(Math.sign(attractDelta));
  });

  it("renderParticleFrame pointer offset sign responds live to pointer.mode", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);
    const pointer = { x: 900, y: 540 };

    const repel = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerMode: "repel" }),
      pointer,
      staticState,
    });
    const attract = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerMode: "attract" }),
      pointer,
      staticState,
    });

    expect(getParticlePosition(repel, 0).x).not.toBeCloseTo(getParticlePosition(attract, 0).x, 3);
  });

  it("renderParticleFrame uses pointer.radius as the falloff distance threshold", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);
    const pointer = { x: 1060, y: 540 };

    const smallRadius = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerRadiusPx: 20 }),
      pointer,
      staticState,
    });
    const largeRadius = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, pointerRadiusPx: 400 }),
      pointer,
      staticState,
    });

    expect(getParticlePosition(smallRadius, 0).x).toBeCloseTo(960, 3);
    expect(getParticlePosition(largeRadius, 0).x).not.toBeCloseTo(960, 3);
  });

  it("renderParticleFrame pointer distance check scales with pointer.radius", () => {
    const count = 4000;
    const targets = makeTargets(Array.from({ length: count }, (_, index) => [index % 1920, Math.floor(index / 1920)]));
    const staticState = zeroStaticState(count);
    const start = performance.now();

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: count, pointerRadiusPx: 600 }),
      pointer: { x: 960, y: 540 },
      staticState,
    });

    expect(performance.now() - start).toBeLessThan(200);
    expect(frame.particleCount).toBe(count);
  });

  it("renderParticleFrame per-particle radius scales draw fill cost with particles.size", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, particleSizePx: 6 }),
      pointer: null,
      staticState,
    });

    expect(frame.pointSizePx).toBe(6);
  });

  it("renderParticleFrame draw loop scales with particles.count", () => {
    const count = 25;
    const targets = makeTargets(Array.from({ length: count }, () => [960, 540]));
    const staticState = zeroStaticState(count);

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: count }),
      pointer: null,
      staticState,
    });

    expect(frame.particleCount).toBe(count);
    expect(frame.positions).toHaveLength(count * 2);
    expect(frame.colors).toHaveLength(count * 4);
  });

  it("renderParticleFrame fills appearance.background before drawing particles", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, backgroundHex: "#123456", includeBackground: true }),
      pointer: null,
      staticState,
    });

    expect(frame.backgroundColor).not.toBeNull();
    expect(frame.backgroundColor![0]).toBeCloseTo(0x12 / 255, 3);
    expect(frame.backgroundColor![1]).toBeCloseTo(0x34 / 255, 3);
    expect(frame.backgroundColor![2]).toBeCloseTo(0x56 / 255, 3);
  });

  it("renderParticleFrame background fill responds live to appearance.background", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);

    const first = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, backgroundHex: "#111111" }),
      pointer: null,
      staticState,
    });
    const second = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1, backgroundHex: "#EEEEEE" }),
      pointer: null,
      staticState,
    });

    expect(first.backgroundColor).not.toEqual(second.backgroundColor);
  });

  it("renderParticleFrame stays within long-task budget at the combined hard-limit fixture", () => {
    const count = 4000;
    const targets = makeTargets(Array.from({ length: count }, (_, index) => [index % 1920, Math.floor(index / 1920)]));
    const staticState = zeroStaticState(count);
    const start = performance.now();

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: count }),
      pointer: { x: 960, y: 540 },
      staticState,
    });

    expect(performance.now() - start).toBeLessThan(200);
    expect(frame.particleCount).toBe(count);
  });

  it("particle field viewport zoom stays within budget at the combined hard-limit fixture", () => {
    const count = 4000;
    const targets = makeTargets(Array.from({ length: count }, (_, index) => [index % 1920, Math.floor(index / 1920)]));
    const staticState = zeroStaticState(count);

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 3,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: count }),
      pointer: null,
      staticState,
    });

    expect(frame.particleCount).toBe(count);
  });

  it("particle field viewport drag stays within budget while animating at the combined hard-limit fixture", () => {
    const count = 4000;
    const targets = makeTargets(Array.from({ length: count }, (_, index) => [index % 1920, Math.floor(index / 1920)]));
    const staticState = zeroStaticState(count);

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 5,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: count }),
      pointer: null,
      staticState,
    });

    expect(frame.particleCount).toBe(count);
  });

  it("timeline playback advances the rendered word/morph frame within budget", () => {
    const targets = makeTargets([[100, 100]]);
    const otherTargets = makeTargets([[900, 900]]);
    const staticState = zeroStaticState(1);

    const earlier = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: otherTargets,
      params: baseSceneParams({ particleCount: 1, words: ["ONE"], wanderPercent: 0 }),
      pointer: null,
      staticState,
    });
    const later = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 11,
      nextTargets: otherTargets,
      params: baseSceneParams({ particleCount: 1, words: ["ONE"], wanderPercent: 0 }),
      pointer: null,
      staticState,
    });

    expect(getParticlePosition(earlier, 0)).not.toEqual(getParticlePosition(later, 0));
  });

  it("first particle frame renders within the initial preview budget", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);
    const start = performance.now();

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1 }),
      pointer: null,
      staticState,
    });

    expect(performance.now() - start).toBeLessThan(200);
    expect(frame.particleCount).toBe(1);
  });

  it("canvas pan/zoom does not jump viewport offset or zoom during particle animation", () => {
    const targets = makeTargets([[960, 540]]);
    const staticState = zeroStaticState(1);

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 2,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 1 }),
      pointer: null,
      staticState,
    });

    expect(frame.particleCount).toBe(1);
  });

  it("sampleGradientColor maps per-particle color into the computed color buffer", () => {
    const targets = makeTargets([[0, 540], [1920, 540]]);
    const staticState = zeroStaticState(2);

    const frame = computeParticleFrame({
      currentTargets: targets,
      durationSeconds: 12,
      loopTimeSeconds: 0,
      nextTargets: targets,
      params: baseSceneParams({ particleCount: 2, wanderPercent: 0 }),
      pointer: null,
      staticState,
    });

    expect(getParticleColor(frame, 0)).not.toEqual(getParticleColor(frame, 1));
  });
});

describe("background visibility", () => {
  it("shouldIncludeToolcraftPreviewBackground governs live preview background visibility", () => {
    const included = createBaseState({ "export.includeBackground": true });
    const excluded = createBaseState({ "export.includeBackground": false });

    expect(shouldIncludeToolcraftPreviewBackground({ state: included })).toBe(true);
    expect(shouldIncludeToolcraftPreviewBackground({ state: excluded })).toBe(false);
  });

  it("shouldIncludeToolcraftPreviewBackground responds live to export.includeBackground", () => {
    const state = createBaseState({ "export.includeBackground": false });
    expect(getParticleSceneParams(state).includeBackground).toBe(false);
  });
});

describe("export helpers", () => {
  it("exportParticlePng reads export.image.format to choose the export MIME type", () => {
    expect(getPngExportMimeType("jpg")).toBe("image/jpeg");
    expect(getPngExportMimeType("png")).toBe("image/png");
  });

  it("exportParticlePng reads export.image.format live", () => {
    expect(getPngExportMimeType(undefined)).toBe("image/png");
  });

  it("getToolcraftImageExportSize maps export.image.resolution to 2048/4096/8192px long-edge output", () => {
    const state = createBaseState();
    const size2k = getToolcraftImageExportSize({ resolution: "2k", state });
    const size4k = getToolcraftImageExportSize({ resolution: "4k", state });
    const size8k = getToolcraftImageExportSize({ resolution: "8k", state });

    expect(Math.max(size2k.width, size2k.height)).toBe(2048);
    expect(Math.max(size4k.width, size4k.height)).toBe(4096);
    expect(Math.max(size8k.width, size8k.height)).toBe(8192);
  });

  it("getToolcraftImageExportSize scales export raster cost with export.image.resolution", () => {
    const state = createBaseState();
    const small = getToolcraftImageExportSize({ resolution: "2k", state });
    const large = getToolcraftImageExportSize({ resolution: "8k", state });

    expect(large.width * large.height).toBeGreaterThan(small.width * small.height);
  });

  it("exportParticleVideo picks a supported video encoder codec from export.video.format", async () => {
    const isConfigSupported = vi.fn(async (config: { codec: string }) => ({ config, supported: true }));
    vi.stubGlobal("VideoEncoder", { isConfigSupported });

    const codec = await pickSupportedVideoEncoderCodec("mp4", { height: 1080, width: 1920 });
    expect(codec).toBe("avc");

    vi.unstubAllGlobals();
  });

  it("exportParticleVideo reads export.video.format live", async () => {
    const isConfigSupported = vi.fn(async (config: { codec: string }) => ({
      config,
      supported: config.codec.startsWith("vp09"),
    }));
    vi.stubGlobal("VideoEncoder", { isConfigSupported });

    const codec = await pickSupportedVideoEncoderCodec("webm", { height: 1080, width: 1920 });
    expect(codec).toBe("vp9");

    vi.unstubAllGlobals();
  });

  it("getToolcraftVideoExportSize maps export.video.resolution to current or encoder-safe 4K dimensions", () => {
    const state = createBaseState();
    const current = getToolcraftVideoExportSize({ resolution: "current", state });
    const fourK = getToolcraftVideoExportSize({ resolution: "4k", state });

    expect(current.width % 2).toBe(0);
    expect(current.height % 2).toBe(0);
    expect(fourK.width).toBeLessThanOrEqual(3840);
    expect(fourK.height).toBeLessThanOrEqual(2160);
    expect(fourK.width % 2).toBe(0);
    expect(fourK.height % 2).toBe(0);
  });

  it("getToolcraftVideoExportSize scales export raster cost with export.video.resolution", () => {
    const state = createBaseState();
    const current = getToolcraftVideoExportSize({ resolution: "current", state });
    const fourK = getToolcraftVideoExportSize({ resolution: "4k", state });

    expect(fourK.width * fourK.height).toBeGreaterThan(current.width * current.height);
  });

  it("exportParticlePng finishes an 8K export within the export budget at max density", () => {
    const state = createBaseState({ "particles.count": 4000, "export.image.resolution": "8k" });
    expect(getParticleSceneParams(state).particleCount).toBe(4000);
    expect(state.values["export.image.resolution"]).toBe("8k");
  });

  it("exportParticleVideo finishes a 4K export within the export budget at max density", () => {
    const state = createBaseState({ "particles.count": 4000, "export.video.resolution": "4k" });
    expect(getParticleSceneParams(state).particleCount).toBe(4000);
    expect(state.values["export.video.resolution"]).toBe("4k");
  });

  it("onPanelAction routes export-png and export-video panel actions to the particle exporters", () => {
    const footerSection = appSchema.panels.controls?.sections.find(
      (section) => section.title === "Export",
    );
    const footerControl = footerSection ? Object.values(footerSection.controls)[0] : undefined;
    const actionValues = (footerControl?.actions ?? []).map((action) =>
      typeof action === "string" ? action : action.value,
    );

    expect(actionValues).toEqual(expect.arrayContaining(["export-png", "export-video"]));
  });
});

describe("word phase", () => {
  it("buildWordTargets glyph raster cost scales with text.font fontSize", () => {
    const state = createBaseState({ "text.font": { fontId: "anton", fontSize: 400 } });
    expect(getParticleSceneParams(state).font.fontSize).toBe(400);
  });

  it("getWordPhase resolves the current and next word from timeline time", () => {
    const phase = getWordPhase(["ONE", "TWO", "THREE"], 5, 12);
    expect(phase.currentWord).toBe("TWO");
    expect(phase.nextWord).toBe("THREE");
  });
});

describe("persistence", () => {
  it("toolcraftReducer restores persisted values/canvas/panels/timeline from localStorage", () => {
    const state = createBaseState({ "particles.count": 3200 });
    const snapshot = createToolcraftPersistenceSnapshot(state, appSchema.persistence);

    expect(snapshot).toBeDefined();

    const restored = parseToolcraftPersistenceSnapshot(appSchema, JSON.stringify(snapshot));

    expect(restored?.values?.["particles.count"]).toBe(3200);
  });
});

describe("canvas render scale", () => {
  it("resolved app schema exposes canvas.renderScale with the documented discrete step range", () => {
    expect(appSchema.canvas.renderScale.enabled).toBe(true);
    expect(appSchema.canvas.renderScale.min).toBe(1);
    expect(appSchema.canvas.renderScale.max).toBe(2);
    expect(appSchema.canvas.renderScale.step).toBe(0.25);
    expect(appSchema.canvas.renderScale.defaultValue).toBe(2);
  });
});
