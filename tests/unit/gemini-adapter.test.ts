import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiAdapter } from "../../src/adapters/gemini-adapter";

const adapter = new GeminiAdapter();

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, "execCommand");
});

function composer(...lines: string[]): HTMLDivElement {
  const editor = document.createElement("div");
  editor.className = "ql-editor";
  editor.setAttribute("contenteditable", "true");
  editor.setAttribute("role", "textbox");
  for (const line of lines) {
    const paragraph = document.createElement("p");
    if (line) paragraph.textContent = line;
    else paragraph.appendChild(document.createElement("br"));
    editor.appendChild(paragraph);
  }
  return editor;
}

describe("GeminiAdapter", () => {
  it("matches only the Gemini hostname", () => {
    expect(adapter.matches(new URL("https://gemini.google.com/app?hl=zh"))).toBe(true);
    expect(adapter.matches(new URL("https://gemini.google.com.example.org/"))).toBe(false);
    expect(adapter.matches(new URL("https://chatgpt.com/"))).toBe(false);
  });

  it("accepts assistant containers and rejects excluded descendants", () => {
    const response = document.createElement("model-response");
    const paragraph = document.createElement("p");
    paragraph.textContent = "assistant";
    response.appendChild(paragraph);
    expect(adapter.isInsideAssistantMessage(paragraph.firstChild as Text)).toBe(true);

    for (const [tag, attribute, value] of [
      ["user-query", "class", "query-text"],
      ["div", "data-testid", "user-query"],
      ["div", "data-test-id", "user-query"],
      ["div", "class", "ql-editor"],
      ["div", "contenteditable", "true"],
      ["rich-textarea", "class", "composer"],
      ["div", "data-math-quote-ui", "preview-strip"],
    ] as const) {
      const node = document.createElement(tag);
      node.setAttribute(attribute, value);
      node.append("excluded");
      response.appendChild(node);
      expect(adapter.isInsideAssistantMessage(node.firstChild as Text)).toBe(false);
    }

    const fallback = document.createElement("message-content");
    fallback.className = "model-response-text";
    expect(adapter.isInsideAssistantMessage(fallback)).toBe(true);
    expect(adapter.isInsideAssistantMessage(document.createTextNode("detached"))).toBe(false);
  });

  it("prioritizes the live editor and send bar, then uses fallback selectors", () => {
    const generic = document.createElement("div");
    generic.setAttribute("contenteditable", "true");
    generic.setAttribute("role", "textbox");
    const area = document.createElement("input-area-v2");
    const anchor = document.createElement("div");
    anchor.className = "input-area";
    anchor.dataset.nodeType = "input-area";
    const rich = document.createElement("rich-textarea");
    const editor = composer("");
    rich.appendChild(editor);
    anchor.appendChild(rich);
    area.appendChild(anchor);
    document.body.append(generic, area);

    expect(adapter.getComposerEditor()).toBe(editor);
    expect(adapter.getComposerAnchor()).toBe(anchor);
    anchor.removeAttribute("data-node-type");
    expect(adapter.getComposerAnchor()).toBe(area);
    area.remove();
    expect(adapter.getComposerEditor()).toBe(generic);
    expect(adapter.getComposerAnchor()).toBe(generic);
  });

  it("reads direct Quill paragraphs, preserving empty lines without DOM mutations", () => {
    const editor = composer("第一行", "", "$x$", "");
    const observer = new MutationObserver(() => {});
    observer.observe(editor, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
    expect(adapter.getComposerText(editor)).toBe("第一行\n\n$x$\n");
    expect(observer.takeRecords()).toEqual([]);
    observer.disconnect();

    const blank = composer("", "");
    blank.classList.add("ql-blank");
    expect(adapter.getComposerText(blank)).toBe("");
    blank.textContent = "a\r\nb\rc";
    expect(adapter.getComposerText(blank)).toBe("a\nb\nc");
  });

  it("uses native insertText with a caret at the end for an outside selection", () => {
    const editor = composer("draft");
    const outside = document.createElement("p");
    outside.textContent = "answer";
    document.body.append(outside, editor);
    window.getSelection()?.selectAllChildren(outside);
    const exec = vi.fn(() => {
      expect(document.activeElement).toBe(editor);
      expect(window.getSelection()?.anchorNode).toBe(editor.lastElementChild);
      expect(window.getSelection()?.anchorOffset).toBe(editor.lastElementChild?.childNodes.length);
      editor.appendChild(document.createElement("p")).textContent = "native insert";
      return true;
    });
    document.execCommand = exec;
    expect(adapter.insertQuoteIntoComposer(editor, "> $x$")).toBe(true);
    expect(exec).toHaveBeenCalledExactlyOnceWith("insertText", false, "\n\n> $x$\n\n");
    expect(editor.children).toHaveLength(2);
  });

  it.each([false, true])(
    "appends plain quote paragraphs when native insertion returns %s without changes",
    (result) => {
      const editor = composer("draft");
      const original = editor.firstElementChild;
      const onInput = vi.fn();
      document.body.appendChild(editor);
      document.body.addEventListener("input", onInput, { once: true });
      document.execCommand = vi.fn(() => result);

      expect(adapter.insertQuoteIntoComposer(editor, "> $x$\n> $y$")).toBe(true);
      expect(adapter.getComposerText(editor)).toBe("draft\n\n> $x$\n> $y$\n\n");
      expect(editor.firstElementChild).toBe(original);
      expect(onInput).toHaveBeenCalledOnce();
      expect(onInput.mock.calls[0]?.[0]).toMatchObject({
        bubbles: true,
        inputType: "insertText",
        data: "\n\n> $x$\n> $y$\n\n",
      });
      expect(window.getSelection()?.anchorNode).toBe(editor.lastElementChild);
    },
  );

  it("keeps a native edit that changed the editor despite a false return value", () => {
    const editor = composer("draft");
    document.body.appendChild(editor);
    document.execCommand = vi.fn(() => {
      (editor.firstElementChild as HTMLElement).textContent = "draft and quote";
      return false;
    });
    expect(adapter.insertQuoteIntoComposer(editor, "quote")).toBe(true);
    expect(adapter.getComposerText(editor)).toBe("draft and quote");
    expect(editor.children).toHaveLength(1);
  });

  it("preserves an inline attachment when inserting into a composer with no text", () => {
    const editor = composer("");
    const paragraph = editor.firstElementChild as HTMLElement;
    const image = document.createElement("img");
    paragraph.replaceChildren(image);
    document.body.appendChild(editor);

    expect(adapter.insertQuoteIntoComposer(editor, "$x$")).toBe(true);
    expect(paragraph.firstChild).toBe(image);
    expect(editor.children[1]?.textContent).toBe("$x$");
  });

  it.each([[""], ["draft", ""]])(
    "inserts on the last empty paragraph without an extra newline",
    (...lines) => {
      const editor = composer(...lines);
      document.body.appendChild(editor);
      expect(adapter.insertQuoteIntoComposer(editor, "$x$")).toBe(true);
      expect(adapter.getComposerText(editor)).toBe(
        lines.length === 1 ? "$x$\n\n" : "draft\n$x$\n\n",
      );
    },
  );

  it("finds query text and fallback containers and excludes extension UI from raw lines", () => {
    const query = document.createElement("user-query");
    const text = document.createElement("div");
    text.className = "query-text";
    const first = document.createElement("p");
    const second = document.createElement("p");
    first.className = second.className = "query-text-line";
    const ui = document.createElement("span");
    ui.dataset.mathQuoteUi = "user-bubble";
    ui.textContent = "源码";
    first.append(" $x$ ", ui);
    second.append(" $y$");
    text.append(first, second);
    query.appendChild(text);
    const testQuery = document.createElement("div");
    testQuery.dataset.testId = "user-query";
    const testText = document.createElement("p");
    testText.className = "query-text";
    testQuery.appendChild(testText);
    const fallback = document.createElement("user-query");
    const nested = document.createElement("user-query");
    const line = document.createElement("div");
    line.append("second", document.createElement("br"), "third");
    nested.append("first", line, "fourth");
    fallback.appendChild(nested);
    document.body.append(query, testQuery, fallback);

    expect(adapter.findUserBubbles(document)).toEqual([text, testText, fallback]);
    expect(adapter.findUserBubbles(query)).toEqual([text]);
    expect(adapter.extractUserBubbleRawText(text)).toBe(" $x$ \n $y$");
    expect(adapter.extractUserBubbleRawText(fallback)).toBe("first\nsecond\nthird\nfourth");
  });
});
