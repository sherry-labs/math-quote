import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GeminiAdapter } from "../../src/adapters/gemini-adapter";
import { DEFAULT_SETTINGS } from "../../src/core/types";
import { PreviewStripController } from "../../src/extension/preview-strip";
import { QuoteController } from "../../src/extension/quote-button";
import { loadSettings, saveSettings, subscribeSettings } from "../../src/extension/settings";
import { UserBubbleController } from "../../src/extension/user-bubble";
import { buildDtftFixture, DTFT_FORWARD, DTFT_INVERSE } from "../fixtures/math-fixtures";

const adapter = new GeminiAdapter();
const controllers: { destroy(): void }[] = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.destroy();
  window.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  document.getElementById("math-quote-katex-fonts")?.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function composer(text: string, left = 60) {
  const anchor = document.createElement("div");
  anchor.className = "input-area";
  anchor.dataset.nodeType = "input-area";
  const rich = document.createElement("rich-textarea");
  const editor = document.createElement("div");
  editor.className = "ql-editor";
  editor.setAttribute("contenteditable", "true");
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  editor.appendChild(paragraph);
  rich.appendChild(editor);
  anchor.appendChild(rich);
  vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(new DOMRect(left, 420, 650, 72));
  if (typeof editor.checkVisibility === "function") {
    vi.spyOn(editor, "checkVisibility").mockReturnValue(true);
  }
  document.body.appendChild(anchor);
  return { anchor, editor, paragraph };
}

function host(kind: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(`[data-math-quote-ui="${kind}"]`);
  if (!element) throw new Error(`Missing UI host: ${kind}`);
  return element;
}

function startPreview(): PreviewStripController {
  const controller = new PreviewStripController(adapter, DEFAULT_SETTINGS);
  controllers.push(controller);
  return controller;
}

describe("PreviewStripController", () => {
  it("docks a collapsible preview above the anchor only when the composer contains math", async () => {
    const { anchor, editor, paragraph } = composer("plain text");
    const controller = startPreview();
    const preview = host("preview-strip");
    const shadow = preview.shadowRoot as ShadowRoot;
    const toggle = shadow.querySelector("button") as HTMLButtonElement;
    const body = shadow.querySelector<HTMLElement>("#mq-preview-body") as HTMLElement;
    expect(preview.parentElement).toBe(document.body);
    expect(preview.hidden).toBe(true);

    paragraph.textContent = String.raw`$$${DTFT_FORWARD}$$ $$${DTFT_INVERSE}$$ $\frac{1}{2}$`;
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(32);
    expect(preview.hidden).toBe(false);
    expect(preview.style.left).toBe("60px");
    expect(preview.style.width).toBe("650px");
    expect(preview.style.bottom).toBe(`${window.innerHeight - 420 + 8}px`);
    expect(shadow.querySelectorAll(".katex")).toHaveLength(3);
    expect(shadow.querySelector(".count")?.textContent).toBe("3");
    expect(body.textContent).toContain("\\sum");
    expect(body.textContent).toContain("\\int");
    expect(anchor.contains(preview)).toBe(false);
    expect(paragraph.textContent).toContain(DTFT_FORWARD);

    expect(toggle.textContent).toBe("折叠");
    toggle.click();
    expect(body.hidden).toBe(true);
    expect(toggle.textContent).toBe("展开");
    toggle.click();
    expect(body.hidden).toBe(false);

    controller.updateSettings({ ...DEFAULT_SETTINGS, enablePreviewBar: false });
    expect(preview.hidden).toBe(true);
    controller.updateSettings(DEFAULT_SETTINGS);
    expect(preview.hidden).toBe(false);
    paragraph.textContent = "plain again";
    await vi.advanceTimersByTimeAsync(32);
    expect(preview.hidden).toBe(true);
  });

  it("does not read the editor during IME and updates immediately on compositionend", async () => {
    const { editor, paragraph } = composer("$x$");
    const controller = startPreview();
    const read = vi.spyOn(adapter, "getComposerText");
    const preview = host("preview-strip");
    const annotation = () => preview.shadowRoot?.querySelector("annotation")?.textContent;
    expect(annotation()).toBe("x");

    editor.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    paragraph.textContent = "草稿 $y$";
    editor.dispatchEvent(new InputEvent("input", { bubbles: true, isComposing: true }));
    controller.syncNow();
    await vi.advanceTimersByTimeAsync(32);
    expect(read).not.toHaveBeenCalled();
    expect(annotation()).toBe("x");

    editor.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    expect(annotation()).toBe("y");
    expect(read).toHaveBeenCalledOnce();
  });

  it("reattaches after a SPA composer replacement and hides when the composer is removed", async () => {
    const first = composer("$x$");
    startPreview();
    const preview = host("preview-strip");
    first.anchor.remove();
    await vi.advanceTimersByTimeAsync(32);
    expect(preview.hidden).toBe(true);

    const next = composer("$z$", 100);
    await vi.advanceTimersByTimeAsync(32);
    expect(preview.style.left).toBe("100px");
    expect(preview.shadowRoot?.querySelector("annotation")?.textContent).toBe("z");
    next.paragraph.textContent = "$w$";
    next.editor.dispatchEvent(new Event("input"));
    await vi.advanceTimersByTimeAsync(32);
    expect(preview.shadowRoot?.querySelector("annotation")?.textContent).toBe("w");
  });
});

function startQuote() {
  const controller = new QuoteController(adapter, DEFAULT_SETTINGS);
  controllers.push(controller);
  const response = document.createElement("model-response");
  const fixture = buildDtftFixture(document);
  response.appendChild(fixture);
  document.body.appendChild(response);
  return { controller, response, inverse: fixture.querySelector("li:last-child") as HTMLLIElement };
}

function select(start: Node, startOffset: number, end: Node, endOffset: number): Range {
  const range = document.createRange();
  range.setStart(start, startOffset);
  range.setEnd(end, endOffset);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  return range;
}

function copy(target: Node = document) {
  const event = new Event("copy", { bubbles: true, cancelable: true });
  const setData = vi.fn();
  Object.defineProperty(event, "clipboardData", { value: { setData } });
  target.dispatchEvent(event);
  return { event, setData };
}

describe("QuoteController", () => {
  it("copies a clipped DTFT item 2 with the original number and raw LaTeX", () => {
    const { controller, inverse } = startQuote();
    const first = inverse.firstChild as Text;
    const last = inverse.lastChild as Text;
    select(first, first.data.indexOf("给定"), last, "即可恢复原序列".length);
    const { event, setData } = copy();
    expect(event.defaultPrevented).toBe(true);
    expect(setData).toHaveBeenCalledExactlyOnceWith(
      "text/plain",
      `2. 给定变换 $X(e^{j\\omega})$，在区间 $[-\\pi, \\pi]$ 上积分：\n$$\n${DTFT_INVERSE}\n$$\n即可恢复原序列`,
    );

    controller.updateSettings({ ...DEFAULT_SETTINGS, enableCopyFix: false });
    expect(copy().event.defaultPrevented).toBe(false);
  });

  it("leaves ordinary selections, mixed selections and editable copy events alone", () => {
    const { response, inverse } = startQuote();
    const plain = document.createTextNode("plain response");
    response.appendChild(plain);
    select(plain, 0, plain, plain.length);
    const ordinary = copy();
    expect(ordinary.event.defaultPrevented).toBe(false);
    expect(ordinary.setData).not.toHaveBeenCalled();

    const input = document.createElement("textarea");
    document.body.appendChild(input);
    const first = inverse.firstChild as Text;
    select(first, 0, first, first.length);
    expect(copy(input).event.defaultPrevented).toBe(false);
    const user = document.createElement("user-query");
    user.textContent = "$x$";
    document.body.appendChild(user);
    select(first, 0, user, user.childNodes.length);
    expect(copy().event.defaultPrevented).toBe(false);
  });

  it("preserves selection on button mousedown and inserts a formatted quote", async () => {
    const { editor } = composer("draft");
    const { inverse } = startQuote();
    const first = inverse.firstChild as Text;
    const range = select(first, first.data.indexOf("给定"), first, first.length);
    Object.defineProperty(range, "getBoundingClientRect", {
      value: () => new DOMRect(30, 100, 200, 24),
    });
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    await vi.advanceTimersByTimeAsync(32);
    const floating = host("quote-button");
    const button = floating.shadowRoot?.querySelector("button") as HTMLButtonElement;
    expect(floating.hidden).toBe(false);
    expect(button.textContent).toBe("引用到输入框");
    const down = new MouseEvent("mousedown", { bubbles: true, composed: true, cancelable: true });
    button.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(window.getSelection()?.toString()).toBe("给定变换 ");
    button.click();
    expect(adapter.getComposerText(editor)).toBe("draft\n\n> 2. 给定变换\n\n");
    expect(window.getSelection()?.isCollapsed).toBe(true);
    expect(floating.hidden).toBe(true);
  });

  it("dismisses a quote on outside click and when selection scrolls out of the viewport", async () => {
    const { inverse } = startQuote();
    const first = inverse.firstChild as Text;
    let top = 100;
    const selectAt = (offset: number) => {
      const range = select(first, offset, first, first.length);
      Object.defineProperty(range, "getBoundingClientRect", {
        value: () => new DOMRect(10, top, 20, 15),
      });
      document.dispatchEvent(new Event("selectionchange"));
    };
    selectAt(0);
    await vi.advanceTimersByTimeAsync(32);
    const floating = host("quote-button");
    expect(floating.hidden).toBe(false);
    document.body.click();
    expect(floating.hidden).toBe(true);
    document.dispatchEvent(new MouseEvent("mouseup"));
    await vi.advanceTimersByTimeAsync(32);
    expect(floating.hidden).toBe(true);

    selectAt(1);
    await vi.advanceTimersByTimeAsync(32);
    expect(floating.hidden).toBe(false);
    top = -200;
    window.dispatchEvent(new Event("scroll"));
    await vi.advanceTimersByTimeAsync(32);
    expect(floating.hidden).toBe(true);
  });

  it("stays visible after a real mouse drag selection that ends with mouseup + click", async () => {
    const { inverse } = startQuote();
    const first = inverse.firstChild as Text;
    document.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    const range = select(first, first.data.indexOf("给定"), first, first.length);
    Object.defineProperty(range, "getBoundingClientRect", {
      value: () => new DOMRect(20, 120, 180, 22),
    });
    document.dispatchEvent(new Event("selectionchange"));
    await vi.advanceTimersByTimeAsync(32);
    const floating = host("quote-button");
    expect(floating.hidden).toBe(true);
    document.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    document.body.click();
    await vi.advanceTimersByTimeAsync(32);
    expect(floating.hidden).toBe(false);
  });
});

function userBubble(text: string) {
  const query = document.createElement("user-query");
  const bubble = document.createElement("div");
  bubble.className = "query-text";
  const line = document.createElement("p");
  line.className = "query-text-line";
  line.textContent = text;
  bubble.appendChild(line);
  query.appendChild(bubble);
  document.body.appendChild(query);
  return { query, bubble, line };
}

function startBubbles(): UserBubbleController {
  const controller = new UserBubbleController(adapter, DEFAULT_SETTINGS);
  controllers.push(controller);
  return controller;
}

describe("UserBubbleController", () => {
  it("renders in a shadow root and restores the original nodes and inline display on toggle or disable", () => {
    const { bubble, line } = userBubble("原文 $x^2$");
    line.style.setProperty("display", "inline-block", "important");
    const originalText = line.firstChild;
    const read = vi.spyOn(adapter, "extractUserBubbleRawText");
    const controller = startBubbles();
    const view = host("user-bubble");
    const rendered = view.shadowRoot?.querySelector<HTMLElement>(".mq-bubble-rendered");
    const toggle = view.shadowRoot?.querySelector("button") as HTMLButtonElement;
    expect(view.parentElement).toBe(bubble);
    expect(rendered?.querySelector(".katex")).not.toBeNull();
    expect(line.dataset.mqOrigHidden).toBe("1");
    expect(line.style.display).toBe("none");
    expect(toggle.textContent).toBe("源码");

    toggle.click();
    expect(toggle.textContent).toBe("渲染");
    expect(rendered?.hidden).toBe(true);
    expect(line.style.display).toBe("inline-block");
    expect(line.style.getPropertyPriority("display")).toBe("important");
    expect(line.firstChild).toBe(originalText);
    toggle.click();
    expect(rendered?.hidden).toBe(false);
    expect(read).toHaveBeenCalledOnce();

    controller.updateSettings({ ...DEFAULT_SETTINGS, enableUserBubbleRender: false });
    expect(bubble.children).toHaveLength(1);
    expect(bubble.firstElementChild).toBe(line);
    expect(line.style.display).toBe("inline-block");
    expect(line.dataset.mqOrigHidden).toBeUndefined();
    expect(line.textContent).toBe("原文 $x^2$");
  });

  it("skips Voyager markers and existing KaTeX, including a renderer that arrives later", async () => {
    const marked = userBubble("$marked$");
    marked.query.dataset.voyagerRendered = "true";
    const typeset = userBubble("$typeset$");
    typeset.line.classList.add("katex");
    const late = userBubble("$late$");
    startBubbles();
    expect(marked.line.getAttribute("style")).toBeNull();
    expect(typeset.line.getAttribute("style")).toBeNull();
    expect(host("user-bubble").parentElement).toBe(late.bubble);

    const voyager = document.createElement("span");
    voyager.className = "katex";
    late.line.appendChild(voyager);
    await vi.advanceTimersByTimeAsync(100);
    expect(late.bubble.querySelector("[data-math-quote-ui]")).toBeNull();
    expect(late.line.getAttribute("style")).toBeNull();
    expect(late.line.contains(voyager)).toBe(true);
  });

  it("renders new bubbles and preserves bare text nodes when destroyed", async () => {
    const controller = startBubbles();
    const bubble = document.createElement("user-query");
    const raw = document.createTextNode("原文 $x$");
    bubble.appendChild(raw);
    document.body.appendChild(bubble);
    await vi.advanceTimersByTimeAsync(100);
    expect(host("user-bubble").shadowRoot?.querySelector("annotation")?.textContent).toBe("x");
    expect(bubble.firstChild).toBe(raw);
    expect(bubble.style.fontSize).toBe("0px");
    controller.destroy();
    expect([...bubble.childNodes]).toEqual([raw]);
    expect(bubble.getAttribute("style")).toBeNull();
  });
});

describe("extension settings", () => {
  it("uses defaults when storage is unavailable", async () => {
    vi.stubGlobal("chrome", undefined);
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(await saveSettings({ enableCopyFix: false })).toEqual(DEFAULT_SETTINGS);
    expect(() => subscribeSettings(vi.fn())()).not.toThrow();
  });

  it("keeps a failed sync write in local storage and applies live settings updates", async () => {
    const synced = { enableCopyFix: true };
    const local: Partial<typeof DEFAULT_SETTINGS> = {};
    const syncSet = vi.fn(async (patch) => {
      Object.assign(synced, patch);
    });
    syncSet.mockRejectedValueOnce(new Error("sync quota"));
    const onChanged = { addListener: vi.fn(), removeListener: vi.fn() };
    vi.stubGlobal("chrome", {
      storage: {
        sync: { get: async () => ({ ...synced }), set: syncSet },
        local: {
          get: async () => ({ ...local }),
          set: async (patch: Partial<typeof DEFAULT_SETTINGS>) => Object.assign(local, patch),
          remove: async () => Reflect.deleteProperty(local, "enableCopyFix"),
        },
        onChanged,
      },
    });
    const updated = vi.fn();
    const unsubscribe = subscribeSettings(updated);
    const notify = onChanged.addListener.mock.calls[0]?.[0];
    expect((await saveSettings({ enableCopyFix: false })).enableCopyFix).toBe(false);
    await notify({ enableCopyFix: { oldValue: true, newValue: false } }, "local");
    expect(updated).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, enableCopyFix: false });
    expect((await loadSettings()).enableCopyFix).toBe(false);
    expect((await saveSettings({ enableCopyFix: true })).enableCopyFix).toBe(true);
    expect(local).toEqual({});
    unsubscribe();
    expect(onChanged.removeListener).toHaveBeenCalledWith(notify);
  });
});
