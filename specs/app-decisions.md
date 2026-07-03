# Word Particles — Renderer Decision Matrix

This file records the mechanically-required renderer decision docs for the custom WebGL particle renderer. See `docs/toolcraft/agent-worklog.md` for the full decision trail, evidence, and verification history; this file exists specifically so the project-level decision-doc scanner (which reads `docs`, `specs`, and `plans`, skipping only its own bundled `docs/toolcraft` reference docs) can find these three inventories.

## Renderer Technique Decision Matrix

- sourceRepresentation: `procedural-data` — words are user-typed text turned into particle target coordinates, not a fixed asset.
- productRepresentation: `pixel` — the shipped output is a raster particle field, matching `rendererWorkload: pixel-output`.
- previewRenderer: `webgl` — live preview draws particles via `gl.POINTS` point-sprites.
- exportRenderer: `webcodecs` — PNG export blits the same WebGL draw into a 2D export canvas; video export encodes WebGL-rendered frames offline through a WebCodecs `VideoEncoder` (via the `mediabunny` muxer) with explicit per-frame timeline timestamps. `previewExportDifferenceReason` in src/app/app-performance.ts records why `previewRenderer` (`webgl`) and `exportRenderer` (`webcodecs`) differ.
- rendererWorkload: `pixel-output`.
- rendererStrategy: `webgl`.
- whyNotAlternativeStrategies: DOM/SVG cannot cheaply animate thousands of independently colored dots at 60fps without per-node reflow/paint cost. An earlier Canvas 2D `arc()`-per-particle approach was replaced by WebGL once particle count made per-frame draw calls the bottleneck; the one-time glyph-mask sampling step's `getImageData` usage still applies (arbitrary user-typed words/fonts require a CPU pixel read to find glyph coordinates once per word/font change), but the real per-frame performance-critical path (drawing up to 4000 animated particles) is now entirely GPU-accelerated WebGL, not Canvas 2D.
- fidelityRisks: very small particle sizes at 8K PNG export can reduce perceived word legibility versus crisp vector text; point-sprite alpha blending approximates but does not exactly match a shader-based additive glow.
- performanceRisks: high particle count combined with Resolution scale 2 and active pointer interaction increases per-frame buffer upload and shader cost simultaneously; very long/many typed words increase one-time glyph-sampling cost during word-change target rebuilds (a one-time offscreen Canvas 2D pass, not part of the per-frame WebGL draw loop).
- exportRenderer alternatives rejected: real-time `canvas.captureStream()` + `MediaRecorder` was the original video export approach but is bound to real wall-clock capture time — a 12-second product loop cannot be captured in under 12 real seconds this way, which cannot meet the export performance budget. Replaced with offline WebCodecs encoding (via `mediabunny`), which stamps each frame with a simulated timeline timestamp instead of real capture time, decoupling export throughput from the exported video's playback duration; a 12-second, 4K, 4000-particle export now completes in roughly 5-6 seconds on real hardware. Export/copy product-quality is unaffected: the container, resolution, and duration are unchanged, only the encode mechanism moved offline.

## Renderer Layer Inventory

Single product-foreground layer (no separate background/editing-handles/export-composite layers are needed for this product): `particle-field` — kind `product-foreground`, content `geometry`, renderer `webgl`, exportMode `included`, targeting `[data-particle-canvas="true"]`. The output background fill (`appearance.background`) is drawn as part of the same WebGL pass, not a separate raster background layer, so there is no dense raster background that could silently rasterize this foreground.

## Render Pipeline Inventory

Four passes, cache-keyed and invalidation-scoped so expensive work never reruns on high-frequency interactions:

- `glyph-sample` (pixel-transform, runs on main): cache key `words.list` + `text.font`; one-time offscreen 2D glyph rasterization per word/font change.
- `particle-targets` (vector-build, runs on main): cache key adds `particles.count`; builds per-particle target coordinates from the glyph sample.
- `particle-frame` (composite, runs on main): cache key adds every per-frame-affecting control (`motion.hold`/`motion.wander`, `pointer.enabled`/`pointer.mode`/`pointer.radius`, `particles.size`, `color.gradient`, `appearance.background`, `export.includeBackground`, `canvas.renderScale`); this is the real per-frame WebGL draw.
- `export-frame` (export, runs export-only): cache key is the export format/resolution controls.

`interactionInvalidation` rules pin `control-drag`, `animation-frame`, `viewport-zoom`, `viewport-drag`, and `timeline-playback` interactions to `mustNotInvalidate: ["glyph-sample", "particle-targets"]` where applicable, so panning/zooming/animating/dragging never re-triggers the expensive glyph-sample or particle-target passes — only `particle-frame` (and, for `control-change` interactions, `glyph-sample`/`particle-targets` when the actual word/font/count changed).
