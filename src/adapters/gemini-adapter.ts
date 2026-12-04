import type { SiteAdapter } from "./site-adapter";

const USER_QUERY = 'user-query, [data-testid="user-query"], [data-test-id="user-query"]';
const USER_QUERY_TEXT = USER_QUERY.split(", ")
  .map((query) => `${query} .query-text`)
  .join(", ");
const OWN_UI = "[data-math-quote-ui]";
const ASSISTANT_RESPONSE = [
  "model-response",
  '[data-testid="model-response"]',
  '[data-test-id="model-response"]',
  "message-content.model-response-text",
  ".model-response-text",
  ".response-content .markdown",
].join(", ");
const EXCLUDED = `rich-textarea, .ql-editor, [contenteditable="true"], ${USER_QUERY}, ${OWN_UI}`;

const EDITOR_SELECTORS = [
  'rich-textarea div.ql-editor[contenteditable="true"]',
  'rich-textarea [contenteditable="true"][role="textbox"]',
  'div.ql-editor[contenteditable="true"][role="textbox"]',
  'div[contenteditable="true"][role="textbox"]',
];
const ANCHOR_SELECTORS = [
  'div.input-area[data-node-type="input-area"]',
  "input-area-v2",
  "fieldset.input-area-fieldset",
  "rich-textarea",
];

function firstMatch(selectors: string[]): HTMLElement | null {
  for (const selector of selectors) {
    const element = document.querySelector<HTMLElement>(selector);
    if (element) return element;
  }
  return null;
}

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

function isEmptyParagraph(node: Node | null): node is HTMLParagraphElement {
  return (
    node instanceof HTMLParagraphElement &&
    !node.textContent &&
    (!node.firstElementChild ||
      (node.children.length === 1 && node.firstElementChild.localName === "br"))
  );
}

function moveCaretToEnd(editor: HTMLElement, selection: Selection): void {
  const caret = editor.ownerDocument.createRange();
  const last = editor.lastChild;
  if (last instanceof HTMLParagraphElement) {
    caret.selectNodeContents(last);
    caret.collapse(isEmptyParagraph(last));
  } else {
    caret.selectNodeContents(editor);
    caret.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(caret);
}

function textWithoutUi(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? "";
  if (node instanceof Element && !node.matches(OWN_UI)) {
    return Array.from(node.childNodes, textWithoutUi).join("");
  }
  return "";
}

function readBubbleChildren(parent: Element): string {
  let text = "";
  let afterBlock = false;
  for (const node of parent.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.textContent) continue;
      if (afterBlock) text += "\n";
      text += node.textContent;
      afterBlock = false;
    } else if (node instanceof Element && !node.matches(OWN_UI)) {
      const block = node.matches("p, div");
      if ((block && text && !text.endsWith("\n")) || afterBlock) text += "\n";
      text += node.matches("br") ? "\n" : readBubbleChildren(node);
      afterBlock = block;
    }
  }
  return text;
}

export class GeminiAdapter implements SiteAdapter {
  readonly id = "gemini";

  matches(url: URL): boolean {
    return url.hostname === "gemini.google.com";
  }

  isInsideAssistantMessage(node: Node): boolean {
    const element = node instanceof Element ? node : node.parentElement;
    return Boolean(element && !element.closest(EXCLUDED) && element.closest(ASSISTANT_RESPONSE));
  }

  getComposerEditor(): HTMLElement | null {
    return firstMatch(EDITOR_SELECTORS);
  }

  getComposerAnchor(): HTMLElement | null {
    return firstMatch(ANCHOR_SELECTORS) ?? this.getComposerEditor();
  }

  getComposerText(editor: HTMLElement): string {
    const paragraphs = Array.from(editor.children).filter((child) => child.localName === "p");
    const text = paragraphs.length
      ? paragraphs.map((paragraph) => paragraph.textContent ?? "").join("\n")
      : // biome-ignore lint/performance/useDomNodeTextContent: The generic editor needs visual line breaks.
        (editor.innerText ?? editor.textContent ?? "");
    return editor.classList.contains("ql-blank") && !text.trim() ? "" : normalizeNewlines(text);
  }

  insertQuoteIntoComposer(editor: HTMLElement, text: string): boolean {
    const doc = editor.ownerDocument;
    const selection = doc.getSelection();
    const wasInside = Boolean(
      selection && editor.contains(selection.anchorNode) && editor.contains(selection.focusNode),
    );
    editor.focus();
    if (
      selection &&
      (!wasInside ||
        !editor.contains(selection.anchorNode) ||
        !editor.contains(selection.focusNode))
    ) {
      moveCaretToEnd(editor, selection);
    }

    const before = this.getComposerText(editor);
    const prefix = before && !before.endsWith("\n") ? "\n\n" : "";
    const payload = `${prefix}${normalizeNewlines(text)}\n\n`;
    if (doc.execCommand) {
      doc.execCommand("insertText", false, payload);
      if (this.getComposerText(editor) !== before) return true;
    }

    const lines = payload.split("\n");
    const last = editor.lastElementChild;
    if ((!before || before.endsWith("\n")) && isEmptyParagraph(last)) {
      last.textContent = lines.shift() ?? "";
      if (!last.textContent) last.appendChild(doc.createElement("br"));
    } else if (prefix) {
      // The first split entry is the end of the existing line.
      lines.shift();
    }
    for (const line of lines) {
      const paragraph = doc.createElement("p");
      if (line) paragraph.textContent = line;
      else paragraph.appendChild(doc.createElement("br"));
      editor.appendChild(paragraph);
    }
    if (selection) moveCaretToEnd(editor, selection);

    let input: Event;
    try {
      input = new InputEvent("input", { bubbles: true, inputType: "insertText", data: payload });
    } catch {
      input = new Event("input", { bubbles: true });
    }
    editor.dispatchEvent(input);
    return true;
  }

  findUserBubbles(root: ParentNode): HTMLElement[] {
    const bubbles = Array.from(root.querySelectorAll<HTMLElement>(USER_QUERY_TEXT)).filter(
      (text) => !text.parentElement?.closest(".query-text") && !text.closest(OWN_UI),
    );
    const queries = Array.from(root.querySelectorAll<HTMLElement>("user-query"));
    if (root instanceof HTMLElement && root.matches("user-query")) queries.unshift(root);
    for (const query of queries) {
      if (
        !query.parentElement?.closest("user-query, .query-text") &&
        !query.closest(OWN_UI) &&
        !query.querySelector(".query-text")
      )
        bubbles.push(query);
    }
    return bubbles;
  }

  extractUserBubbleRawText(bubble: HTMLElement): string {
    const lines = Array.from(bubble.querySelectorAll(".query-text-line")).filter(
      (line) => !line.closest(OWN_UI) && !line.parentElement?.closest(".query-text-line"),
    );
    return lines.length ? lines.map(textWithoutUi).join("\n") : readBubbleChildren(bubble);
  }
}
