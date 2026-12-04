import { DEFAULT_SETTINGS, type MathQuoteSettings } from "../core/types";
import { loadSettings, saveSettings } from "../extension/settings";

async function bindSettings(): Promise<void> {
  const form = document.querySelector<HTMLFormElement>("#settings");
  const status = document.getElementById("status");
  if (!form || !status) return;

  const settings = await loadSettings();
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof MathQuoteSettings)[]) {
    const input = form.elements.namedItem(key);
    if (!(input instanceof HTMLInputElement)) continue;
    input.checked = settings[key];
    input.disabled = false;
    input.addEventListener("change", async () => {
      input.disabled = true;
      status.hidden = true;
      try {
        input.checked = (await saveSettings({ [key]: input.checked }))[key];
      } catch {
        input.checked = (await loadSettings())[key];
        status.textContent = "无法保存设置，请重试。";
        status.hidden = false;
      } finally {
        input.disabled = false;
      }
    });
  }
}

void bindSettings();
