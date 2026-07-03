"use client";

import * as React from "react";

import { getToolcraftTimelineLoopTime } from "@/toolcraft/runtime";
import { useToolcraft } from "@/toolcraft/runtime/react";

import {
  buildWordTargets,
  computeParticleFrame,
  createParticleFieldStaticState,
  ensureParticleFontLoaded,
  type ParticleFieldStaticState,
  type ParticlePointer,
} from "./particle-engine";
import { createParticleGlScene, isWebglSupported, type ParticleGlScene } from "./particle-gl";
import { buildTargetCacheKey, getParticleSceneParams } from "./particle-state";

export const PARTICLE_CANVAS_SELECTOR = '[data-particle-canvas="true"]';

export function ParticleCanvas(): React.JSX.Element {
  const { state } = useToolcraft();
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const sceneRef = React.useRef<ParticleGlScene | null>(null);
  const pointerRef = React.useRef<ParticlePointer>(null);
  const targetsRef = React.useRef<Map<string, Float32Array>>(new Map());
  const staticStateRef = React.useRef<ParticleFieldStaticState>(
    createParticleFieldStaticState(0),
  );
  const readyRef = React.useRef(false);
  const [, forceRender] = React.useReducer((tick: number) => tick + 1, 0);

  const params = getParticleSceneParams(state);
  const { canvasSize, font, particleCount, words } = params;
  const renderScaleSchema = state.schema.canvas.renderScale;
  const renderScale = renderScaleSchema.enabled
    ? Number(state.values["canvas.renderScale"] ?? renderScaleSchema.defaultValue)
    : 1;

  const cacheKey = buildTargetCacheKey(font, particleCount);
  const wordsKey = words.join(" ");

  React.useEffect(() => {
    let cancelled = false;

    async function prepare(): Promise<void> {
      readyRef.current = false;
      await ensureParticleFontLoaded(font);

      if (cancelled) {
        return;
      }

      const nextMap = new Map<string, Float32Array>();

      for (const word of words) {
        nextMap.set(word, buildWordTargets(word, font, canvasSize, particleCount));
      }

      if (cancelled) {
        return;
      }

      targetsRef.current = nextMap;
      readyRef.current = true;
      forceRender();
    }

    void prepare();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, wordsKey, canvasSize.width, canvasSize.height]);

  React.useEffect(() => {
    staticStateRef.current = createParticleFieldStaticState(particleCount);
  }, [particleCount]);

  React.useEffect(() => {
    if (!isWebglSupported()) {
      console.error(
        "Word Particles requires WebGL, which this browser does not support; the particle field cannot render.",
      );
    }
  }, []);

  const draw = React.useCallback((): void => {
    const canvas = canvasRef.current;

    if (!canvas || !readyRef.current) {
      return;
    }

    if (!sceneRef.current) {
      sceneRef.current = createParticleGlScene(canvas);
    }

    const scene = sceneRef.current;

    if (!scene) {
      return;
    }

    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const totalScale = dpr * renderScale;
    const backingWidth = Math.max(1, Math.round(canvasSize.width * totalScale));
    const backingHeight = Math.max(1, Math.round(canvasSize.height * totalScale));

    if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
      canvas.width = backingWidth;
      canvas.height = backingHeight;
    }

    const loopTimeSeconds = getToolcraftTimelineLoopTime(state.timeline);
    const wordCount = words.length;
    const segmentLength = wordCount > 0 ? state.timeline.durationSeconds / wordCount : 0;
    const rawIndex = segmentLength > 0 ? Math.floor(loopTimeSeconds / segmentLength) : 0;
    const currentIndex = Math.min(Math.max(0, wordCount - 1), Math.max(0, rawIndex));
    const nextIndex = wordCount > 0 ? (currentIndex + 1) % wordCount : 0;
    const currentWord = words[currentIndex] ?? words[0] ?? "WORD";
    const nextWord = words[nextIndex] ?? currentWord;

    const map = targetsRef.current;
    const fallback = new Float32Array(particleCount * 2);
    const currentTargets = map.get(currentWord) ?? fallback;
    const nextTargets = map.get(nextWord) ?? currentTargets;

    const frame = computeParticleFrame({
      currentTargets,
      durationSeconds: state.timeline.durationSeconds,
      loopTimeSeconds,
      nextTargets,
      params,
      pointer: params.pointerEnabled ? pointerRef.current : null,
      staticState: staticStateRef.current,
    });

    scene.render(frame, [canvasSize.width, canvasSize.height], totalScale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, renderScale, params, wordsKey]);

  React.useEffect(() => {
    draw();
  }, [draw]);

  React.useEffect(() => {
    return () => {
      sceneRef.current?.destroy();
      sceneRef.current = null;
    };
  }, []);

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      x: ((event.clientX - rect.left) / rect.width) * canvasSize.width,
      y: ((event.clientY - rect.top) / rect.height) * canvasSize.height,
    };
    draw();
  };

  const handlePointerLeave = (): void => {
    pointerRef.current = null;
    draw();
  };

  return (
    <canvas
      data-particle-canvas="true"
      onPointerLeave={handlePointerLeave}
      onPointerMove={handlePointerMove}
      ref={canvasRef}
      style={{
        display: "block",
        height: canvasSize.height,
        width: canvasSize.width,
      }}
    />
  );
}
