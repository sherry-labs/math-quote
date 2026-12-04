import { describe, expect, it, vi } from "vitest";
import { renderMathToElement, renderSegmentsToFragment, renderTextWithMath } from "../../src/core";

describe("KaTeX rendering", () => {
  it.each([
    [String.raw`\frac{1}{2}`, "mfrac"],
    [String.raw`\sum_{n=0}^{\infty} x[n]`, "mo"],
    [String.raw`\int_{-\pi}^{\pi} f(x)\,dx`, "mo"],
  ])("renders %s with local KaTeX", (tex, mathMlTag) => {
    const host = document.createElement("div");
    expect(renderMathToElement(tex, host, true)).toBe(true);
    expect(host.querySelector(`.katex-display math ${mathMlTag}`)).not.toBeNull();
    expect(host.querySelector("annotation")?.textContent).toBe(tex);
  });

  it("renders mixed prose with inline and display wrappers and text line breaks", () => {
    const host = document.createElement("div");
    host.append("Previous render");
    const source = String.raw`Evaluate $x[n]$.
$$\frac{1}{2}$$
Done.`;
    expect(renderTextWithMath(source, host)).toEqual({ formulaCount: 2, hasMath: true });
    expect(host.firstChild?.textContent).toBe("Evaluate ");
    expect(host.querySelector("span.mq-math-inline > .katex")).not.toBeNull();
    expect(host.querySelector("div.mq-math-block > .katex-display")).not.toBeNull();
    expect(host.querySelectorAll("br")).toHaveLength(2);
    expect(host.lastChild?.textContent).toBe("Done.");
  });

  it("constructs a fragment in the supplied document and keeps plain text literal", () => {
    const doc = document.implementation.createHTMLDocument();
    const fragment = renderSegmentsToFragment([{ type: "text", content: "<b>\r\ntext</b>" }], doc);
    expect(fragment.ownerDocument).toBe(doc);
    expect(fragment.querySelector("br")?.ownerDocument).toBe(doc);
    expect(fragment.querySelector("b")).toBeNull();
    expect(fragment.textContent).toBe("<b>text</b>");
  });

  it("never assigns to innerHTML on the target or child elements", () => {
    const host = document.createElement("div");
    const rejectHtml = vi.fn(() => {
      throw new Error("Trusted Types violation");
    });
    Object.defineProperty(host, "innerHTML", { set: rejectHtml });
    const childSetter = vi
      .spyOn(Element.prototype, "innerHTML", "set")
      .mockImplementation(rejectHtml);
    try {
      expect(renderMathToElement(String.raw`\frac{1}{2}`, host, false)).toBe(true);
      expect(renderTextWithMath("Text $x$ and $$y$$", host)).toEqual({
        formulaCount: 2,
        hasMath: true,
      });
      expect(host.querySelectorAll(".katex")).toHaveLength(2);
      expect(rejectHtml).not.toHaveBeenCalled();
    } finally {
      childSetter.mockRestore();
    }
  });

  it("returns false for invalid TeX and preserves readable error text", () => {
    const host = document.createElement("div");
    const invalid = String.raw`\frac{1}{`;
    expect(renderMathToElement(invalid, host, false)).toBe(false);
    expect(host.textContent).toBe(invalid);
    expect(renderTextWithMath("typing $x", host)).toEqual({ formulaCount: 0, hasMath: false });
    expect(host.textContent).toBe("typing $x");
  });
});
