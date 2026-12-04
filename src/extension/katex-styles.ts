import rawKatexCss from "katex/dist/katex.min.css?raw";

const FONT_FACE = /@font-face\s*\{[^}]*\}/gi;
const FONT_SRC = /\bsrc\s*:\s*([^;}]+)/i;
const WOFF2_URL = /url\(\s*["']?(?:[^"'()\s]*\/)?([^/"'()\s]+\.woff2)["']?\s*\)/i;

export function extractFontFaceCss(
  katexCss: string,
  resolveFontUrl: (filename: string) => string,
): string {
  return Array.from(katexCss.matchAll(FONT_FACE), ([rule]) => {
    const source = FONT_SRC.exec(rule)?.[1];
    const filename = source && WOFF2_URL.exec(source)?.[1];
    if (!filename) return "";
    const url = resolveFontUrl(filename).replace(/[\\"]/g, "\\$&");
    return rule.replace(FONT_SRC, () => `src: url("${url}") format("woff2")`);
  })
    .filter(Boolean)
    .join("\n");
}

export function stripFontFaceRules(katexCss: string): string {
  return katexCss.replace(FONT_FACE, "");
}

export const STRUCTURAL_KATEX_CSS = stripFontFaceRules(rawKatexCss);

export function ensureLightDomKatexFonts(doc: Document = document): void {
  if (!doc.head || doc.getElementById("math-quote-katex-fonts")) return;
  const style = doc.createElement("style");
  style.id = "math-quote-katex-fonts";
  style.textContent = extractFontFaceCss(rawKatexCss, (filename) => {
    const path = `assets/katex/fonts/${filename}`;
    return globalThis.chrome?.runtime?.getURL?.(path) ?? path;
  });
  doc.head.appendChild(style);
}

export function attachShadowStyles(shadowRoot: ShadowRoot, ...cssChunks: string[]): void {
  const css = cssChunks.join("\n");
  const doc = shadowRoot.ownerDocument;
  const StyleSheet = doc.defaultView?.CSSStyleSheet;
  if (StyleSheet?.prototype.replaceSync && "adoptedStyleSheets" in shadowRoot) {
    try {
      const sheet = new StyleSheet();
      sheet.replaceSync(css);
      shadowRoot.adoptedStyleSheets = [...shadowRoot.adoptedStyleSheets, sheet];
      return;
    } catch {
      // Some documents cannot adopt a constructed stylesheet.
    }
  }
  const style = doc.createElement("style");
  style.textContent = css;
  shadowRoot.appendChild(style);
}
