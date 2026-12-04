import { getListNestingDepth, getOrderedListItemNumber } from "./list-numbering";
import {
  extractLatexFromMathElement,
  findOutermostMathRoot,
  isMathElement,
} from "./math-extractor";
import type { ExtractedQuote, QuoteExtractionOptions } from "./types";

const BLOCK_ELEMENTS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "div",
  "dl",
  "dt",
  "dd",
  "figcaption",
  "figure",
  "footer",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "main",
  "p",
  "pre",
  "section",
  "tr",
]);

interface ListItem {
  marker: string;
  ordered: boolean;
  emitted: boolean;
}

function getListItem(el: HTMLLIElement): ListItem | undefined {
  const ordinal = getOrderedListItemNumber(el);
  if (ordinal === null && el.parentElement?.tagName !== "UL") return;

  const indent = "  ".repeat(getListNestingDepth(el));
  return {
    marker: `${indent}${ordinal === null ? "-" : `${ordinal}.`}`,
    ordered: ordinal !== null,
    emitted: false,
  };
}

function isAtEdge(node: Node, offset: number, root: Node, end: boolean): boolean {
  const length = node.nodeType === node.TEXT_NODE ? (node as Text).length : node.childNodes.length;
  if (offset !== (end ? length : 0)) return false;

  for (let current: Node | null = node; current; current = current.parentNode) {
    if (current === root) return true;
    if (end ? current.nextSibling : current.previousSibling) return false;
  }
  return false;
}

export function formatAsBlockquote(text: string): string {
  return text
    .split(/\r\n?|\n/)
    .map((line) => (line.trim() ? `> ${line}` : ">"))
    .join("\n");
}

export function extractSelectionFromRange(
  range: Range,
  options?: QuoteExtractionOptions,
): ExtractedQuote {
  const quote: ExtractedQuote = { text: "", hasRestoredListNumbers: false, formulaCount: 0 };
  if (range.collapsed) return quote;

  const chunks: string[] = [];
  let pendingBreaks = 0;
  let pendingSpace = false;

  function lineBreak(count: number) {
    pendingBreaks = Math.max(pendingBreaks, count);
    pendingSpace = false;
  }

  function write(content: string, item?: ListItem, display = false) {
    if (item && !item.emitted) {
      if (chunks.length) chunks.push("\n");
      chunks.push(item.marker, display ? "\n" : " ");
      item.emitted = true;
      quote.hasRestoredListNumbers ||= item.ordered;
    } else if (chunks.length) {
      if (pendingBreaks) chunks.push("\n".repeat(pendingBreaks));
      else if (pendingSpace) chunks.push(" ");
    }
    chunks.push(content);
    pendingBreaks = 0;
    pendingSpace = false;
  }

  function visit(node: Node, item?: ListItem) {
    if (!range.intersectsNode(node)) return;

    if (node.nodeType === node.TEXT_NODE) {
      const source = (node as Text).data;
      const start = node === range.startContainer ? range.startOffset : 0;
      const end = node === range.endContainer ? range.endOffset : source.length;
      const selected = source.slice(start, end).replace(/[\t\n\f\r ]+/g, " ");
      const content = selected.replace(/^ | $/g, "");
      pendingSpace ||= selected.startsWith(" ");
      if (content) write(content, item);
      pendingSpace ||= selected.endsWith(" ");
      return;
    }

    const el = node.nodeType === node.ELEMENT_NODE ? (node as Element) : null;
    if (el && isMathElement(el)) {
      // A caret at a wrapper's content edge can touch it without selecting any of it.
      if (
        isAtEdge(range.startContainer, range.startOffset, el, true) ||
        isAtEdge(range.endContainer, range.endOffset, el, false)
      )
        return;

      const math = extractLatexFromMathElement(el);
      if (math) {
        const [open, close] = math.display
          ? (options?.blockDelimiters ?? ["$$\n", "\n$$"])
          : (options?.inlineDelimiters ?? ["$", "$"]);
        if (math.display) lineBreak(1);
        write(`${open}${math.tex}${close}`, item, math.display);
        if (math.display) lineBreak(1);
        quote.formulaCount++;
      }
      return;
    }

    const tag = el?.localName ?? "";
    if (tag === "br") {
      lineBreak(Math.min(2, pendingBreaks + 1));
      return;
    }

    const listBoundary = tag === "li" || tag === "ol" || tag === "ul";
    const breaks = listBoundary ? 1 : BLOCK_ELEMENTS.has(tag) ? 2 : 0;
    if (breaks) lineBreak(breaks);
    const childItem = tag === "li" ? getListItem(el as HTMLLIElement) : item;
    for (let child = node.firstChild; child; child = child.nextSibling) visit(child, childItem);
    if (breaks) lineBreak(breaks);
  }

  const common = range.commonAncestorContainer;
  const mathRoot = findOutermostMathRoot(common);
  const root = mathRoot ?? common;
  const element = root.nodeType === root.ELEMENT_NODE ? (root as Element) : root.parentElement;
  visit(element?.closest("li") ?? root);

  const text = chunks
    .join("")
    .replace(/[ \t]+(?=\n|$)/g, "")
    .replace(/\n{3,}/g, "\n\n");
  quote.text = text && options?.asBlockquote ? formatAsBlockquote(text) : text;
  return quote;
}
