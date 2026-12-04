import { describe, expect, it } from "vitest";
import { extractSelectionFromRange, formatAsBlockquote, parseMathSegments } from "../../src/core";
import {
  buildDtftFixture,
  buildFftFixture,
  createGeminiMathHtml,
  DTFT_FORWARD,
  DTFT_INVERSE,
  FFT_BUTTERFLY,
  FFT_COMPLEXITY,
} from "../fixtures/math-fixtures";

function makeRange(start: Node, startOffset: number, end: Node, endOffset: number): Range {
  const range = document.createRange();
  range.setStart(start, startOffset);
  range.setEnd(end, endOffset);
  return range;
}

function contents(node: Node): Range {
  const range = document.createRange();
  range.selectNodeContents(node);
  return range;
}

function dtftItems() {
  const fixture = buildDtftFixture(document);
  return {
    forward: fixture.querySelector("li:first-child") as HTMLLIElement,
    inverse: fixture.querySelector("li:last-child") as HTMLLIElement,
  };
}

describe("DTFT Range extraction", () => {
  it("restores item 2 when the selection starts and ends mid-sentence", () => {
    const { inverse } = dtftItems();
    const first = inverse.firstChild as Text;
    const last = inverse.lastChild as Text;
    const range = makeRange(first, first.data.indexOf("给定"), last, "即可恢复原序列".length);
    expect(extractSelectionFromRange(range)).toEqual({
      text: `2. 给定变换 $X(e^{j\\omega})$，在区间 $[-\\pi, \\pi]$ 上积分：\n$$\n${DTFT_INVERSE}\n$$\n即可恢复原序列`,
      hasRestoredListNumbers: true,
      formulaCount: 3,
    });
  });

  it("clips a cross-item selection at both offsets and restores both ordinals", () => {
    const { forward, inverse } = dtftItems();
    const start = forward.childNodes[2] as Text;
    const end = inverse.childNodes[2] as Text;
    const range = makeRange(start, start.data.indexOf("频域"), end, "，在".length);
    expect(extractSelectionFromRange(range)).toEqual({
      text: `1. 频域变量为 $\\omega$。公式如下：\n$$\n${DTFT_FORWARD}\n$$\n这是正变换的结论。\n2. DTFT 反变换：给定变换 $X(e^{j\\omega})$，在`,
      hasRestoredListNumbers: true,
      formulaCount: 3,
    });
  });

  it("extracts a formula once when either endpoint is inside a deep KaTeX visual span", () => {
    const { forward } = dtftItems();
    const visual = forward.querySelector(".math-inline .katex-html") as HTMLElement;
    const deepText = document.createTreeWalker(visual, NodeFilter.SHOW_TEXT).nextNode() as Text;
    const after = forward.childNodes[2] as Text;
    expect(extractSelectionFromRange(makeRange(deepText, 1, after, after.length))).toEqual({
      text: "1. $x[n]$ 的频域变量为",
      hasRestoredListNumbers: true,
      formulaCount: 1,
    });
    const before = forward.firstChild as Text;
    expect(
      extractSelectionFromRange(makeRange(before, before.data.indexOf("时域"), deepText, 1)),
    ).toEqual({ text: "1. 时域序列 $x[n]$", hasRestoredListNumbers: true, formulaCount: 1 });
  });

  it("treats a selection entirely inside MathML as one formula", () => {
    const { inverse } = dtftItems();
    const annotation = inverse.querySelector(".math-block annotation")?.firstChild as Text;
    expect(extractSelectionFromRange(makeRange(annotation, 2, annotation, 5))).toEqual({
      text: `2.\n$$\n${DTFT_INVERSE}\n$$`,
      hasRestoredListNumbers: true,
      formulaCount: 1,
    });
  });

  it("excludes an unselected item at the end or start boundary", () => {
    const { forward, inverse } = dtftItems();
    const forwardTail = forward.lastChild as Text;
    const inverseHead = inverse.firstChild as Text;
    for (const boundary of [inverse, inverseHead]) {
      expect(extractSelectionFromRange(makeRange(forwardTail, 0, boundary, 0))).toEqual({
        text: "1. 这是正变换的结论。",
        hasRestoredListNumbers: true,
        formulaCount: 0,
      });
    }
    expect(
      extractSelectionFromRange(
        makeRange(forward, forward.childNodes.length, inverseHead, "DTFT 反变换".length),
      ),
    ).toEqual({ text: "2. DTFT 反变换", hasRestoredListNumbers: true, formulaCount: 0 });
  });

  it("excludes adjacent math when the selection only touches its boundary", () => {
    const { forward } = dtftItems();
    const formula = forward.querySelector(".math-inline") as HTMLElement;
    const before = forward.firstChild as Text;
    const after = forward.childNodes[2] as Text;
    for (const [end, offset] of [
      [forward, 1],
      [formula, 0],
    ] as const) {
      expect(extractSelectionFromRange(makeRange(before, 0, end, offset))).toEqual({
        text: "1. DTFT 正变换：时域序列",
        hasRestoredListNumbers: true,
        formulaCount: 0,
      });
    }
    const visual = formula.querySelector(".katex-html") as HTMLElement;
    for (const start of [formula, visual]) {
      expect(
        extractSelectionFromRange(makeRange(start, start.childNodes.length, after, after.length)),
      ).toEqual({ text: "1. 的频域变量为", hasRestoredListNumbers: true, formulaCount: 0 });
    }
  });

  it("does not mutate the source DOM or move the selection endpoints", () => {
    const { inverse } = dtftItems();
    const start = inverse.firstChild as Text;
    const end = inverse.lastChild as Text;
    const range = makeRange(start, 2, end, 3);
    const observer = new MutationObserver(() => {});
    observer.observe(inverse, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    extractSelectionFromRange(range);
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();
    expect(range.startContainer).toBe(start);
    expect(range.startOffset).toBe(2);
    expect(range.endContainer).toBe(end);
    expect(range.endOffset).toBe(3);
  });
});

describe("FFT Range extraction", () => {
  it("restores multi-item numbering and emits nested bullets in document order once", () => {
    const fixture = buildFftFixture(document);
    expect(
      extractSelectionFromRange(contents(fixture.querySelector("ol") as HTMLOListElement)),
    ).toEqual({
      text: `1. Radix-2 DIT-FFT 偶奇分解\n  - 偶数索引\n  - 奇数索引\n2. 蝶形运算 $${FFT_BUTTERFLY}$\n3. 复杂度 $${FFT_COMPLEXITY}$`,
      hasRestoredListNumbers: true,
      formulaCount: 2,
    });
  });

  it("selects only nested unordered items with indentation and no parent marker", () => {
    const fixture = buildFftFixture(document);
    const nested = fixture.querySelector("ul") as HTMLUListElement;
    expect(extractSelectionFromRange(contents(nested))).toEqual({
      text: "  - 偶数索引\n  - 奇数索引",
      hasRestoredListNumbers: false,
      formulaCount: 0,
    });
  });

  it("keeps original ordinals for shifted, value-reset, and reversed lists", () => {
    const fixture = buildFftFixture(document);
    const shifted = fixture.children[1] as HTMLOListElement;
    const reversed = fixture.children[2] as HTMLOListElement;
    expect(extractSelectionFromRange(contents(shifted))).toEqual({
      text: "3. 指定起始值\n5. 重置编号\n6. 按新编号递增",
      hasRestoredListNumbers: true,
      formulaCount: 0,
    });
    expect(extractSelectionFromRange(contents(reversed))).toEqual({
      text: "2. 倒序首项\n1. 倒序末项",
      hasRestoredListNumbers: true,
      formulaCount: 0,
    });
  });

  it("restores an ordered item nested inside an unordered item", () => {
    const fixture = buildFftFixture(document);
    const mainList = fixture.children[0] as HTMLOListElement;
    const shifted = fixture.children[1] as HTMLOListElement;
    const bullet = mainList.querySelector("ul > li") as HTMLLIElement;
    bullet.append(shifted);
    const selected = shifted.children[1]?.firstChild as Text;
    expect(extractSelectionFromRange(makeRange(selected, 2, selected, selected.length))).toEqual({
      text: "    5. 编号",
      hasRestoredListNumbers: true,
      formulaCount: 0,
    });
  });
});

describe("Range formatting", () => {
  it("preserves paragraphs and renders inline and block math outside lists", () => {
    const root = document.createElement("div");
    const first = document.createElement("p");
    first.append("  Evaluate  ", createGeminiMathHtml(document, "x[n]", false, false), ".  ");
    const second = document.createElement("p");
    second.append("Second paragraph.", document.createElement("br"), "Next line.");
    root.append(first, second, createGeminiMathHtml(document, DTFT_FORWARD, true, false), "Done.");
    const range = contents(root);
    const expected = `Evaluate $x[n]$.\n\nSecond paragraph.\nNext line.\n\n$$\n${DTFT_FORWARD}\n$$\nDone.`;
    expect(extractSelectionFromRange(range, { asBlockquote: false })).toEqual({
      text: expected,
      hasRestoredListNumbers: false,
      formulaCount: 2,
    });
    expect(extractSelectionFromRange(range, { asBlockquote: true }).text).toBe(
      `> Evaluate $x[n]$.\n>\n> Second paragraph.\n> Next line.\n>\n> $$\n> ${DTFT_FORWARD}\n> $$\n> Done.`,
    );
  });

  it("uses custom delimiters and skips math with no available source", () => {
    const root = document.createElement("div");
    const missing = createGeminiMathHtml(document, "missing", false, false);
    missing.querySelector("annotation")?.remove();
    root.append(
      createGeminiMathHtml(document, "x"),
      missing,
      createGeminiMathHtml(document, "y", true),
    );
    expect(
      extractSelectionFromRange(contents(root), {
        inlineDelimiters: ["\\(", "\\)"],
        blockDelimiters: ["\\[", "\\]"],
      }),
    ).toEqual({ text: "\\(x\\)\n\\[y\\]", hasRestoredListNumbers: false, formulaCount: 2 });
  });

  it("round-trips a quoted DTFT selection through the parser", () => {
    const { inverse } = dtftItems();
    const quote = extractSelectionFromRange(contents(inverse), { asBlockquote: true });
    expect(
      parseMathSegments(quote.text).flatMap((segment) =>
        segment.type === "text" ? [] : [segment.tex],
      ),
    ).toEqual([String.raw`X(e^{j\omega})`, String.raw`[-\pi, \pi]`, DTFT_INVERSE]);
  });

  it("returns empty output for a collapsed range and retains indent inside a blockquote", () => {
    const node = document.createTextNode("text");
    expect(extractSelectionFromRange(makeRange(node, 2, node, 2), { asBlockquote: true })).toEqual({
      text: "",
      hasRestoredListNumbers: false,
      formulaCount: 0,
    });
    expect(formatAsBlockquote("1. parent\n\n  - child")).toBe("> 1. parent\n>\n>   - child");
  });
});
