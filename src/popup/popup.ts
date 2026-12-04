import { DEFAULT_SETTINGS } from "../core/types";

const statusEl = document.getElementById("status");
if (statusEl) {
  statusEl.textContent = `math-quote ready (preview=${String(DEFAULT_SETTINGS.enablePreviewBar)})`;
}
