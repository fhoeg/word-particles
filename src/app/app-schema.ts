import { defineToolcraft } from "@/toolcraft/runtime";

export const appSchema = defineToolcraft({
  canvas: {
    enabled: true,
    renderScale: true,
    sizing: { mode: "editable-output" },
    upload: false,
  },
  export: {
    png: {
      background: "include",
    },
  },
  panels: {
    controls: {
      sections: [
        {
          controls: {
            words: {
              addLabel: "Add word",
              defaultValue: ["TOOLCRAFT", "PARTICLE", "MOTION"],
              hardMaxItems: 10,
              itemControl: {
                commitMode: "content",
                label: false,
                type: "text",
              },
              itemDefaultValue: "WORD",
              label: "Words",
              minItems: 2,
              orderRole: "input",
              performanceReason:
                "The word list and its length drive glyph sampling and particle target rebuilds each time it changes.",
              performanceRole: "workload",
              recommendedMaxItems: 6,
              removeLabel: "Remove word",
              target: "words.list",
              type: "collectionActions",
            },
          },
          title: "Words",
        },
        {
          controls: {
            font: {
              defaultValue: {
                color: "#FFFFFF",
                fontId: "anton",
                fontSize: 220,
                fontWeight: "400",
                letterSpacing: "normal",
                lineHeight: "normal",
                opacity: 100,
                textCase: "uppercase",
              },
              label: "Font",
              orderRole: "primary",
              performanceReason:
                "Font family, weight, size, letter spacing, and line height change glyph rasterization and particle target sampling.",
              performanceRole: "workload",
              target: "text.font",
              type: "fontPicker",
            },
          },
          title: "Typography",
        },
        {
          controls: {
            particleCount: {
              defaultValue: 1600,
              label: "Count",
              max: 4000,
              min: 200,
              orderRole: "primary",
              performanceReason:
                "Particle count directly changes per-frame draw calls and morph computation cost.",
              performanceRole: "workload",
              step: 100,
              target: "particles.count",
              type: "slider",
            },
            particleSize: {
              defaultValue: 2.4,
              label: "Size",
              max: 6,
              min: 1,
              orderRole: "strength",
              performanceReason: "Particle size changes per-particle fill area across the whole rendered field.",
              performanceRole: "workload",
              step: 0.5,
              target: "particles.size",
              type: "slider",
              unit: "px",
            },
          },
          title: "Particles",
        },
        {
          controls: {
            hold: {
              defaultValue: 55,
              label: "Hold",
              max: 90,
              min: 10,
              orderRole: "primary",
              performanceReason:
                "Hold changes how the fixed loop duration is split between the static and morphing phase of each word.",
              performanceRole: "responsiveness",
              step: 1,
              target: "motion.hold",
              type: "slider",
              unit: "%",
            },
            wander: {
              defaultValue: 35,
              label: "Wander",
              max: 100,
              min: 0,
              orderRole: "strength",
              performanceReason:
                "Wander amount changes the per-particle idle-motion math evaluated every frame.",
              performanceRole: "responsiveness",
              step: 1,
              target: "motion.wander",
              type: "slider",
              unit: "%",
            },
          },
          title: "Motion",
        },
        {
          controls: {
            pointerEnabled: {
              defaultValue: true,
              label: "Reactive",
              orderRole: "mode",
              performanceReason:
                "Toggling pointer reactivity changes whether per-frame pointer-distance math runs at all.",
              performanceRole: "responsiveness",
              target: "pointer.enabled",
              type: "switch",
            },
            pointerMode: {
              defaultValue: "repel",
              label: "Force",
              options: [
                { label: "Repel", value: "repel" },
                { label: "Attract", value: "attract" },
              ],
              orderRole: "mode",
              performanceReason: "Force mode changes the sign of the per-particle pointer offset.",
              performanceRole: "responsiveness",
              target: "pointer.mode",
              type: "segmented",
              visibleWhen: { equals: true, target: "pointer.enabled" },
            },
            pointerRadius: {
              defaultValue: 220,
              label: "Radius",
              max: 600,
              min: 60,
              orderRole: "spatial",
              performanceReason:
                "Radius changes the pointer-distance threshold evaluated for every particle each frame.",
              performanceRole: "workload",
              step: 10,
              target: "pointer.radius",
              type: "slider",
              unit: "px",
              visibleWhen: { equals: true, target: "pointer.enabled" },
            },
          },
          title: "Mouse Interaction",
        },
        {
          controls: {
            gradient: {
              defaultValue: {
                angle: 90,
                gradientType: "linear",
                stops: [
                  { color: "#7C3AED", opacity: 100, position: "0%" },
                  { color: "#EC4899", opacity: 100, position: "50%" },
                  { color: "#22D3EE", opacity: 100, position: "100%" },
                ],
              },
              label: "Gradient",
              orderRole: "color",
              performanceReason: "Gradient stops change per-particle color sampling each frame.",
              performanceRole: "responsiveness",
              target: "color.gradient",
              type: "gradient",
            },
          },
          title: "Color System",
        },
        {
          controls: {
            includeBackground: {
              defaultValue: true,
              label: "Include",
              performanceReason: "Toggling background inclusion changes whether the preview/export background fill draws each frame.",
              performanceRole: "responsiveness",
              target: "export.includeBackground",
              type: "switch",
            },
            background: {
              defaultValue: { hex: "#05060A" },
              label: false,
              performanceReason: "Changing the background color changes the clear color used before drawing particles.",
              performanceRole: "responsiveness",
              target: "appearance.background",
              type: "color",
            },
          },
          layoutGroups: [
            {
              columns: 2,
              controls: ["includeBackground", "background"],
              layout: "inline",
            },
          ],
          title: "Background",
        },
        {
          controls: {
            imageFormat: {
              defaultValue: "png",
              label: "Format",
              options: [
                { label: "PNG", value: "png" },
                { label: "JPG", value: "jpg" },
              ],
              performanceReason: "Image format changes the export encode path but not per-frame preview cost.",
              performanceRole: "responsiveness",
              target: "export.image.format",
              type: "select",
            },
            imageResolution: {
              defaultValue: "4k",
              label: "Resolution",
              options: [
                { label: "2K", value: "2k" },
                { label: "4K", value: "4k" },
                { label: "8K", value: "8k" },
              ],
              performanceReason: "Resolution changes the exported PNG pixel dimensions and raster/encode cost.",
              performanceRole: "workload",
              target: "export.image.resolution",
              type: "select",
            },
          },
          layoutGroups: [
            {
              columns: 2,
              controls: ["imageFormat", "imageResolution"],
              layout: "inline",
            },
          ],
          title: "Image Export",
        },
        {
          controls: {
            videoFormat: {
              defaultValue: "mp4",
              label: "Format",
              options: [
                { label: "MP4", value: "mp4" },
                { label: "WebM", value: "webm" },
              ],
              performanceReason: "Video format changes the MediaRecorder container/codec but not per-frame preview cost.",
              performanceRole: "responsiveness",
              target: "export.video.format",
              type: "select",
            },
            videoResolution: {
              defaultValue: "current",
              label: "Resolution",
              options: [
                { label: "Current", value: "current" },
                { label: "4K", value: "4k" },
              ],
              performanceReason: "Resolution changes the exported video pixel dimensions and per-frame recording cost.",
              performanceRole: "workload",
              target: "export.video.resolution",
              type: "select",
            },
          },
          layoutGroups: [
            {
              columns: 2,
              controls: ["videoFormat", "videoResolution"],
              layout: "inline",
            },
          ],
          title: "Video Export",
        },
        {
          controls: {
            footer: {
              actions: [
                {
                  icon: "upload-simple",
                  label: "Export Video",
                  value: "export-video",
                  variant: "default",
                },
                {
                  icon: "upload-simple",
                  label: "Export PNG",
                  value: "export-png",
                  variant: "outline",
                },
              ],
              target: "panel.actions",
              type: "panelActions",
            },
          },
          title: "Export",
        },
      ],
      title: "Controls",
    },
    timeline: {
      defaultDurationSeconds: 12,
      mode: "playback",
    },
  },
  persistence: {
    include: ["values", "canvas", "panels", "timeline"],
    key: "toolcraft:word-particles:state:v1",
    storage: "localStorage",
    version: 1,
  },
  toolbar: {
    history: true,
    radar: true,
    theme: true,
    zoom: true,
  },
});
