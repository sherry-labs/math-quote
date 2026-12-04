import katex from "katex";
import { DEFAULT_SETTINGS } from "../core";

/**
 * Milestone 0 scaffold entry point.
 * Full Gemini adapter, Shadow DOM preview strip, floating quote button,
 * and user bubble renderer will be wired in Milestone 2.
 */
export function bootstrapScaffold(): { ready: boolean; katexVersion: string } {
  return {
    ready: DEFAULT_SETTINGS.enablePreviewBar,
    katexVersion: katex.version,
  };
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  bootstrapScaffold();
}
