import { GeminiAdapter } from "../adapters/gemini-adapter";
import type { MathQuoteSettings } from "../core/types";
import { ensureLightDomKatexFonts } from "./katex-styles";
import { PreviewStripController } from "./preview-strip";
import { QuoteController } from "./quote-button";
import { loadSettings, subscribeSettings } from "./settings";
import { UserBubbleController } from "./user-bubble";

declare global {
  interface Window {
    __MATH_QUOTE_INITIALIZED__?: boolean;
  }
}

async function initialize(): Promise<void> {
  const adapter = new GeminiAdapter();
  if (window.__MATH_QUOTE_INITIALIZED__ || !adapter.matches(new URL(window.location.href))) return;
  window.__MATH_QUOTE_INITIALIZED__ = true;
  ensureLightDomKatexFonts();

  let latest: MathQuoteSettings | undefined;
  const controllers: (QuoteController | PreviewStripController | UserBubbleController)[] = [];
  subscribeSettings((settings) => {
    latest = settings;
    for (const controller of controllers) controller.updateSettings(settings);
  });

  const initial = await loadSettings();
  const settings = latest ?? initial;
  controllers.push(
    new QuoteController(adapter, settings),
    new PreviewStripController(adapter, settings),
    new UserBubbleController(adapter, settings),
  );
}

if (typeof window !== "undefined" && typeof document !== "undefined") void initialize();
