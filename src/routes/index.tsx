import { ToolcraftApp } from "@/toolcraft/runtime/react";

import { appSchema } from "../app/app-schema";
import { downloadBlob, exportParticlePng, exportParticleVideo } from "../app/particle-export";
import { ParticleCanvas } from "../app/particle-canvas";

export function AppHome(): React.JSX.Element {
  return (
    <ToolcraftApp
      canvasContent={<ParticleCanvas />}
      className="h-dvh min-h-dvh"
      onPanelAction={async ({ action, reportProgress, state }) => {
        if (action.value === "export-png") {
          const blob = await exportParticlePng(state, reportProgress);
          const format = state.values["export.image.format"] === "jpg" ? "jpg" : "png";
          downloadBlob(blob, `word-particles.${format}`);
          return blob;
        }

        if (action.value === "export-video") {
          const blob = await exportParticleVideo(state, reportProgress);
          const format = state.values["export.video.format"] === "webm" ? "webm" : "mp4";
          downloadBlob(blob, `word-particles.${format}`);
          return blob;
        }

        return undefined;
      }}
      renderDefaultCanvasMedia={false}
      schema={appSchema}
    />
  );
}
