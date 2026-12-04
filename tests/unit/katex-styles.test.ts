import rawKatexCss from "katex/dist/katex.min.css?raw";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attachShadowStyles,
  ensureLightDomKatexFonts,
  extractFontFaceCss,
  stripFontFaceRules,
} from "../../src/extension/katex-styles";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("KaTeX stylesheet helpers", () => {
  it("rewrites every bundled font face to one local woff2 URL", () => {
    const resolve = vi.fn((filename) => `chrome-extension://test/assets/katex/fonts/${filename}`);
    const css = extractFontFaceCss(rawKatexCss, resolve);
    expect(resolve.mock.calls.length).toBeGreaterThan(10);
    expect(resolve.mock.calls.length).toBe(rawKatexCss.match(/@font-face/g)?.length);
    expect(resolve).toHaveBeenCalledWith("KaTeX_Main-Regular.woff2");
    expect(css).toContain(
      'url("chrome-extension://test/assets/katex/fonts/KaTeX_Main-Regular.woff2") format("woff2")',
    );
    expect(css).not.toMatch(/\.woff\b|\.ttf\b|\.katex\s*\{/);
  });

  it("preserves font descriptors and strips all font-face rules from structural CSS", () => {
    const css = `@font-face {
      font-family: KaTeX_Test; src: url('../fonts/KaTeX_Test.woff2') format('woff2'),
        url(fonts/KaTeX_Test.ttf) format('truetype'); font-weight: 700;
    } .katex { display: inline; } @font-face { src: url(fonts/unsupported.woff); }`;
    expect(extractFontFaceCss(css, (filename) => filename)).toMatch(
      /font-family: KaTeX_Test; src: url\("KaTeX_Test\.woff2"\) format\("woff2"\); font-weight: 700;/,
    );
    expect(stripFontFaceRules(css).trim()).toBe(".katex { display: inline; }");
    expect(stripFontFaceRules(rawKatexCss)).toContain(".katex-display");
    expect(stripFontFaceRules(rawKatexCss)).not.toContain("url(fonts/");
  });

  it("installs light DOM font rules once and attaches structural CSS in the shadow tree", () => {
    const getURL = vi.fn((path) => `chrome-extension://one/${path}`);
    vi.stubGlobal("chrome", { runtime: { getURL } });
    const doc = document.implementation.createHTMLDocument();
    ensureLightDomKatexFonts(doc);
    ensureLightDomKatexFonts(doc);
    expect(doc.head.querySelectorAll("#math-quote-katex-fonts")).toHaveLength(1);
    expect(getURL).toHaveBeenCalledWith("assets/katex/fonts/KaTeX_Main-Regular.woff2");

    const shadow = doc.createElement("div").attachShadow({ mode: "open" });
    attachShadowStyles(shadow, ".katex { display: inline; }", "button { color: red; }");
    expect(shadow.querySelector("style")?.textContent).toBe(
      ".katex { display: inline; }\nbutton { color: red; }",
    );
  });
});
