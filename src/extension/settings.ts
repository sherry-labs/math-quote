import { DEFAULT_SETTINGS, type MathQuoteSettings } from "../core/types";

const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof MathQuoteSettings)[];

function storage(): typeof chrome.storage | undefined {
  return globalThis.chrome?.storage;
}

async function readArea(area?: chrome.storage.StorageArea): Promise<Record<string, unknown>> {
  try {
    return (await area?.get(SETTING_KEYS)) ?? {};
  } catch {
    return {};
  }
}

function booleanSettings(values: Record<string, unknown>): Partial<MathQuoteSettings> {
  const settings: Partial<MathQuoteSettings> = {};
  for (const key of SETTING_KEYS) {
    const value = values[key];
    if (typeof value === "boolean") settings[key] = value;
  }
  return settings;
}

export async function loadSettings(): Promise<MathQuoteSettings> {
  const api = storage();
  const [synced, local] = await Promise.all([readArea(api?.sync), readArea(api?.local)]);
  // Local keys hold failed sync writes until a later save syncs those keys successfully.
  return { ...DEFAULT_SETTINGS, ...booleanSettings(synced), ...booleanSettings(local) };
}

export async function saveSettings(patch: Partial<MathQuoteSettings>): Promise<MathQuoteSettings> {
  const values = booleanSettings(patch);
  const keys = Object.keys(values);
  const api = storage();
  if (!api || !keys.length) return loadSettings();

  if (api.sync) {
    try {
      await api.sync.set(values);
    } catch (error) {
      if (!api.local) throw error;
      await api.local.set(values);
      return loadSettings();
    }
    await api.local?.remove?.(keys).catch(() => undefined);
  } else {
    await api.local?.set(values);
  }
  return loadSettings();
}

export function subscribeSettings(listener: (settings: MathQuoteSettings) => void): () => void {
  const changes = storage()?.onChanged;
  if (!changes) return () => {};

  let revision = 0;
  const handleChange: Parameters<typeof changes.addListener>[0] = async (changed, area) => {
    if (area !== "sync" && area !== "local") return;
    if (!SETTING_KEYS.some((key) => Object.hasOwn(changed, key))) return;
    const current = ++revision;
    const settings = await loadSettings();
    if (current === revision) listener(settings);
  };
  changes.addListener(handleChange);
  return () => {
    revision++;
    changes.removeListener(handleChange);
  };
}
