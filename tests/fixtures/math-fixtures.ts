import katex from "katex";

export const DTFT_FORWARD = String.raw`X(e^{j\omega}) = \sum_{n=-\infty}^{\infty} x[n] e^{-j\omega n}`;
export const DTFT_INVERSE = String.raw`x[n] = \frac{1}{2\pi} \int_{-\pi}^{\pi} X(e^{j\omega}) e^{j\omega n} \, d\omega`;
export const FFT_BUTTERFLY = String.raw`W_N^k = e^{-j\frac{2\pi}{N}k}`;
export const FFT_COMPLEXITY = String.raw`O(N \log_2 N)`;

export function createGeminiMathHtml(
  doc: Document,
  tex: string,
  display = false,
  includeDataMath = true,
): HTMLElement {
  const wrapper = doc.createElement(display ? "div" : "span");
  wrapper.className = display ? "math-block" : "math-inline";
  if (includeDataMath) wrapper.setAttribute("data-math", tex);
  katex.render(tex, wrapper, { displayMode: display });
  return wrapper;
}

export function buildDtftFixture(doc: Document): HTMLDivElement {
  const markdown = doc.createElement("div");
  markdown.className = "markdown";
  const list = doc.createElement("ol");
  const forward = doc.createElement("li");
  forward.append(
    "DTFT 正变换：时域序列 ",
    createGeminiMathHtml(doc, "x[n]"),
    " 的频域变量为 ",
    createGeminiMathHtml(doc, String.raw`\omega`),
    "。公式如下：",
    createGeminiMathHtml(doc, DTFT_FORWARD, true),
    "这是正变换的结论。",
  );

  const inverse = doc.createElement("li");
  inverse.append(
    "DTFT 反变换：给定变换 ",
    createGeminiMathHtml(doc, String.raw`X(e^{j\omega})`),
    "，在区间 ",
    createGeminiMathHtml(doc, String.raw`[-\pi, \pi]`, false, false),
    " 上积分：",
    createGeminiMathHtml(doc, DTFT_INVERSE, true, false),
    "即可恢复原序列。补充说明。",
  );

  list.append(forward, inverse);
  markdown.append(list);
  return markdown;
}

export function buildFftFixture(doc: Document): HTMLDivElement {
  const markdown = doc.createElement("div");
  markdown.className = "markdown";
  const list = doc.createElement("ol");
  const split = doc.createElement("li");
  const butterfly = doc.createElement("li");
  const complexity = doc.createElement("li");
  split.append("Radix-2 DIT-FFT 偶奇分解");
  butterfly.append("蝶形运算 ", createGeminiMathHtml(doc, FFT_BUTTERFLY));
  complexity.append("复杂度 ", createGeminiMathHtml(doc, FFT_COMPLEXITY));

  const nested = doc.createElement("ul");
  const even = doc.createElement("li");
  const odd = doc.createElement("li");
  even.append("偶数索引");
  odd.append("奇数索引");
  nested.append(even, odd);
  split.append(nested);
  list.append(split, butterfly, complexity);

  const shifted = doc.createElement("ol");
  shifted.start = 3;
  const start = doc.createElement("li");
  const reset = doc.createElement("li");
  const next = doc.createElement("li");
  start.append("指定起始值");
  reset.value = 5;
  reset.append("重置编号");
  next.append("按新编号递增");
  shifted.append(start, reset, next);

  const reversed = doc.createElement("ol");
  reversed.reversed = true;
  const first = doc.createElement("li");
  const second = doc.createElement("li");
  first.append("倒序首项");
  second.append("倒序末项");
  reversed.append(first, second);

  markdown.append(list, shifted, reversed);
  return markdown;
}
