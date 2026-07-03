import {
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  WebMOutputFormat,
  getFirstEncodableVideoCodec,
  type VideoCodec,
} from "mediabunny";

import {
  createToolcraftPngExportCanvas,
  getToolcraftVideoExportSize,
  shouldIncludeToolcraftExportBackground,
  type ToolcraftState,
} from "@/toolcraft/runtime";

import {
  buildWordTargets,
  computeParticleFrame,
  createParticleFieldStaticState,
  ensureParticleFontLoaded,
  type ParticleSceneParams,
} from "./particle-engine";
import { createParticleGlScene } from "./particle-gl";
import { getParticleSceneParams } from "./particle-state";

export function getWordPhase(
  words: readonly string[],
  loopTimeSeconds: number,
  durationSeconds: number,
): { currentWord: string; nextWord: string } {
  const wordCount = words.length;
  const currentWord = words[0] ?? "WORD";

  if (wordCount === 0) {
    return { currentWord, nextWord: currentWord };
  }

  const segmentLength = durationSeconds > 0 ? durationSeconds / wordCount : 0;
  const rawIndex = segmentLength > 0 ? Math.floor(loopTimeSeconds / segmentLength) : 0;
  const currentIndex = Math.min(wordCount - 1, Math.max(0, rawIndex));
  const nextIndex = (currentIndex + 1) % wordCount;

  return {
    currentWord: words[currentIndex] ?? currentWord,
    nextWord: words[nextIndex] ?? currentWord,
  };
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportParticlePng(
  state: ToolcraftState,
  reportProgress?: (progress: number) => void,
): Promise<Blob> {
  reportProgress?.(0);

  const params = getParticleSceneParams(state);
  await ensureParticleFontLoaded(params.font);
  reportProgress?.(0.3);

  const loopTimeSeconds = state.timeline.currentTimeSeconds;
  const { currentWord, nextWord } = getWordPhase(
    params.words,
    loopTimeSeconds,
    state.timeline.durationSeconds,
  );
  const currentTargets = buildWordTargets(
    currentWord,
    params.font,
    params.canvasSize,
    params.particleCount,
  );
  const nextTargets =
    nextWord === currentWord
      ? currentTargets
      : buildWordTargets(nextWord, params.font, params.canvasSize, params.particleCount);
  const staticState = createParticleFieldStaticState(params.particleCount);
  reportProgress?.(0.6);

  const drawParams: ParticleSceneParams = { ...params, includeBackground: false };
  const imageResolution = String(state.values["export.image.resolution"] ?? "4k");
  const format = state.values["export.image.format"] === "jpg" ? "jpg" : "png";

  const canvas = createToolcraftPngExportCanvas({
    background: params.backgroundHex,
    includeBackground: params.includeBackground,
    render: ({ context, cssHeight, cssWidth, pixelHeight, pixelWidth }) => {
      const glCanvas = document.createElement("canvas");
      glCanvas.width = pixelWidth;
      glCanvas.height = pixelHeight;
      const scene = createParticleGlScene(glCanvas);

      if (!scene) {
        throw new Error("Particle PNG export requires a WebGL context.");
      }

      const frame = computeParticleFrame({
        currentTargets,
        durationSeconds: state.timeline.durationSeconds,
        loopTimeSeconds,
        nextTargets,
        params: drawParams,
        pointer: null,
        staticState,
      });

      scene.render(frame, [cssWidth, cssHeight], pixelWidth / cssWidth);
      context.drawImage(glCanvas, 0, 0, cssWidth, cssHeight);
      scene.destroy();
    },
    resolution: imageResolution,
    state,
  });
  reportProgress?.(0.85);

  const mimeType = getPngExportMimeType(format);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Particle PNG export failed to produce image data."));
          return;
        }

        reportProgress?.(1);
        resolve(blob);
      },
      mimeType,
      0.95,
    );
  });
}

export function getPngExportMimeType(format: string | undefined): "image/jpeg" | "image/png" {
  return format === "jpg" ? "image/jpeg" : "image/png";
}

export async function pickSupportedVideoEncoderCodec(
  format: "mp4" | "webm",
  size: { height: number; width: number },
): Promise<VideoCodec | null> {
  const candidates: VideoCodec[] = format === "webm" ? ["vp9", "vp8"] : ["avc"];

  return getFirstEncodableVideoCodec(candidates, {
    bitrate: QUALITY_HIGH,
    height: size.height,
    width: size.width,
  });
}

export async function exportParticleVideo(
  state: ToolcraftState,
  reportProgress?: (progress: number) => void,
): Promise<Blob> {
  const params: ParticleSceneParams = {
    ...getParticleSceneParams(state),
    includeBackground: shouldIncludeToolcraftExportBackground({ format: "video", schema: state.schema }),
  };
  await ensureParticleFontLoaded(params.font);

  const targetsByWord = new Map<string, Float32Array>();
  for (const word of params.words) {
    targetsByWord.set(word, buildWordTargets(word, params.font, params.canvasSize, params.particleCount));
  }
  const staticState = createParticleFieldStaticState(params.particleCount);

  const resolution = String(state.values["export.video.resolution"] ?? "current");
  const size = getToolcraftVideoExportSize({ resolution, state });
  const format = state.values["export.video.format"] === "webm" ? "webm" : "mp4";
  const videoEncoderCodec = await pickSupportedVideoEncoderCodec(format, size);

  if (!videoEncoderCodec) {
    throw new Error(`No supported video encoder codec for video format "${format}".`);
  }

  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const maybeScene = createParticleGlScene(canvas);

  if (!maybeScene) {
    throw new Error("Particle video export requires a WebGL context.");
  }

  const scene = maybeScene;
  const devicePixelScale = size.width / params.canvasSize.width;
  const durationSeconds = Math.max(0.1, state.timeline.durationSeconds);
  const fps = 30;
  const frameCount = Math.max(1, Math.round(durationSeconds * fps));
  const frameDurationSeconds = 1 / fps;

  const outputFormat = format === "webm" ? new WebMOutputFormat() : new Mp4OutputFormat();
  const bufferTarget = new BufferTarget();
  const output = new Output({ format: outputFormat, target: bufferTarget });
  const videoSource = new CanvasSource(canvas, {
    bitrate: QUALITY_HIGH,
    codec: videoEncoderCodec,
  });

  output.addVideoTrack(videoSource, { frameRate: fps });

  try {
    await output.start();

    for (let frameIndex = 0; frameIndex < frameCount; frameIndex += 1) {
      // Frame timestamps come from simulated timeline time, not wall-clock capture time,
      // so export throughput is decoupled from the exported video's playback duration.
      const loopTimeSeconds = frameIndex * frameDurationSeconds;
      const { currentWord, nextWord } = getWordPhase(params.words, loopTimeSeconds, durationSeconds);
      const currentTargets = targetsByWord.get(currentWord) ?? new Float32Array(params.particleCount * 2);
      const nextTargets = targetsByWord.get(nextWord) ?? currentTargets;

      const computedFrame = computeParticleFrame({
        currentTargets,
        durationSeconds,
        loopTimeSeconds,
        nextTargets,
        params,
        pointer: null,
        staticState,
      });

      scene.render(computedFrame, [params.canvasSize.width, params.canvasSize.height], devicePixelScale);
      await videoSource.add(loopTimeSeconds, frameDurationSeconds);

      reportProgress?.(Math.min(0.99, (frameIndex + 1) / frameCount));
    }

    videoSource.close();
    await output.finalize();
  } catch (error) {
    await output.cancel();
    scene.destroy();
    throw error instanceof Error ? error : new Error("Particle video export failed during encoding.");
  }

  scene.destroy();
  reportProgress?.(1);

  if (!bufferTarget.buffer) {
    throw new Error("Particle video export did not produce an output buffer.");
  }

  return new Blob([bufferTarget.buffer], { type: outputFormat.mimeType });
}
