import katex from "katex";
import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../../src/core";

describe("Milestone 0 scaffold smoke tests", () => {
  it("exports default settings with all core capabilities enabled", () => {
    expect(DEFAULT_SETTINGS.enableQuoteButton).toBe(true);
    expect(DEFAULT_SETTINGS.enableCopyFix).toBe(true);
    expect(DEFAULT_SETTINGS.enablePreviewBar).toBe(true);
    expect(DEFAULT_SETTINGS.enableUserBubbleRender).toBe(true);
    expect(DEFAULT_SETTINGS.quoteAsBlockquote).toBe(true);
  });

  it("renders DTFT formula via local katex.render without innerHTML sinks", () => {
    const host = document.createElement("div");
    let innerHtmlSetterCalled = false;

    Object.defineProperty(host, "innerHTML", {
      configurable: true,
      set() {
        innerHtmlSetterCalled = true;
        throw new Error("Trusted Types violation: innerHTML must not be used");
      },
      get() {
        return "";
      },
    });

    katex.render(String.raw`X(e^{j\omega}) = \sum_{n=-\infty}^{\infty} x[n] e^{-j\omega n}`, host, {
      displayMode: true,
      throwOnError: false,
    });

    expect(innerHtmlSetterCalled).toBe(false);
    expect(host.querySelector(".katex-display")).not.toBeNull();
    expect(host.querySelector('annotation[encoding="application/x-tex"]')?.textContent).toContain(
      "\\sum_{n=-\\infty}^{\\infty}",
    );
  });
});
