import { describe, expect, it } from "vitest";
import { extractLatexFromMathElement, findOutermostMathRoot, isMathElement } from "../../src/core";
import { createGeminiMathHtml, DTFT_FORWARD } from "../fixtures/math-fixtures";

describe("math DOM extraction", () => {
  it("finds the outermost Gemini display wrapper from deep inside KaTeX", () => {
    const wrapper = createGeminiMathHtml(document, DTFT_FORWARD, true);
    const display = wrapper.querySelector(".katex-display") as HTMLElement;
    const katex = display.querySelector(".katex") as HTMLElement;
    const visual = katex.querySelector(".katex-html .mord") as HTMLElement;
    expect(isMathElement(wrapper)).toBe(true);
    expect(isMathElement(display)).toBe(true);
    expect(isMathElement(katex)).toBe(false);
    expect(isMathElement(visual)).toBe(false);
    expect(findOutermostMathRoot(visual.firstChild ?? visual)).toBe(wrapper);
    expect(findOutermostMathRoot(visual, display)).toBe(display);
    expect(extractLatexFromMathElement(katex)).toEqual({ tex: DTFT_FORWARD, display: true });
  });

  it("recognizes standalone KaTeX and math data attributes", () => {
    const wrapper = createGeminiMathHtml(document, "x[n]", false, false);
    const katex = wrapper.querySelector(".katex") as HTMLElement;
    katex.remove();
    expect(isMathElement(katex)).toBe(true);
    expect(findOutermostMathRoot(katex)).toBe(katex);
    const plain = document.createElement("span");
    expect(isMathElement(plain)).toBe(false);
    expect(findOutermostMathRoot(plain)).toBeNull();

    plain.setAttribute("data-math-inline", "");
    expect(isMathElement(plain)).toBe(true);
    plain.setAttribute("data-math", "  attribute source  ");
    expect(extractLatexFromMathElement(plain)).toEqual({ tex: "attribute source", display: false });
    plain.setAttribute("data-math-block", "");
    expect(extractLatexFromMathElement(plain)).toEqual({ tex: "attribute source", display: true });
  });

  it("prefers local attributes and finds attributes on nested math wrappers", () => {
    const wrapper = createGeminiMathHtml(document, "annotation", false, false);
    const katex = wrapper.querySelector(".katex") as HTMLElement;
    katex.setAttribute("data-math", " descendant ");
    expect(extractLatexFromMathElement(wrapper)).toEqual({ tex: "descendant", display: false });
    wrapper.setAttribute("data-tex", "  local  ");
    expect(extractLatexFromMathElement(wrapper)).toEqual({ tex: "local", display: false });
    katex.setAttribute("data-math", "  ");
    expect(extractLatexFromMathElement(katex)).toEqual({ tex: "local", display: false });
  });

  it("falls back to the trimmed annotation and detects MathML block display", () => {
    const wrapper = createGeminiMathHtml(document, "  x[n]  ", false, false);
    wrapper.querySelector("math")?.setAttribute("display", "block");
    expect(extractLatexFromMathElement(wrapper)).toEqual({ tex: "x[n]", display: true });
    wrapper.querySelector("annotation")?.remove();
    expect(wrapper.textContent).toContain("x");
    expect(extractLatexFromMathElement(wrapper)).toBeNull();
  });
});
