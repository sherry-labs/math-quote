import katex from "katex";
import { parseMathSegments } from "./latex-parser";
import type { MathSegment } from "./types";

export function renderMathToElement(
  tex: string,
  container: HTMLElement,
  displayMode: boolean,
): boolean {
  try {
    katex.render(tex, container, { displayMode, throwOnError: false, strict: false, trust: false });
    return container.querySelector(".katex") !== null;
  } catch {
    container.textContent = tex;
    return false;
  }
}

export function renderSegmentsToFragment(
  segments: readonly MathSegment[],
  doc: Document = document,
): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  for (const segment of segments) {
    if (segment.type === "text") {
      const lines = segment.content.split(/\r\n?|\n/);
      for (const [index, line] of lines.entries()) {
        if (index) fragment.appendChild(doc.createElement("br"));
        if (line) fragment.appendChild(doc.createTextNode(line));
      }
    } else {
      const display = segment.type === "display-math";
      const wrapper = doc.createElement(display ? "div" : "span");
      wrapper.className = display ? "mq-math-block" : "mq-math-inline";
      renderMathToElement(segment.tex, wrapper, display);
      fragment.appendChild(wrapper);
    }
  }
  return fragment;
}

export function renderTextWithMath(
  text: string,
  container: HTMLElement,
): { formulaCount: number; hasMath: boolean } {
  const segments = parseMathSegments(text);
  const formulaCount = segments.filter((segment) => segment.type !== "text").length;
  container.replaceChildren(renderSegmentsToFragment(segments, container.ownerDocument));
  return { formulaCount, hasMath: formulaCount > 0 };
}
