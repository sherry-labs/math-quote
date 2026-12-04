import type { SiteAdapter } from "../adapters/site-adapter";
import { hasMathSegments, type MathQuoteSettings, renderTextWithMath } from "../core";
import { attachShadowStyles, ensureLightDomKatexFonts, STRUCTURAL_KATEX_CSS } from "./katex-styles";

const OWN_UI = "[data-math-quote-ui]";
const VOYAGER = "[data-voyager-rendered]";

const BUBBLE_CSS = `
  :host {
    display: block;
    min-width: 0;
    color-scheme: light dark;
    font: 14px/1.55 system-ui, sans-serif;
  }
  .toolbar { display: flex; justify-content: flex-end; }
  button {
    padding: 1px 7px;
    border: 1px solid light-dark(#b4c4e1, #637595);
    border-radius: 5px;
    background: light-dark(#f5f8ff, #29364f);
    color: light-dark(#234a93, #d5e2ff);
    font: 12px/1.5 system-ui, sans-serif;
    cursor: pointer;
  }
  button:hover { background: light-dark(#e5edff, #354361); }
  button:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
  .mq-bubble-rendered { overflow-wrap: anywhere; }
  .mq-math-block { overflow-x: auto; }
`;

type StyledElement = Element & ElementCSSInlineStyle;

interface BubbleView {
  rawText: string;
  host: HTMLElement;
  rendered: HTMLElement;
  toggle: HTMLButtonElement;
  restore: (() => void)[];
}

function overrideStyle(element: StyledElement, property: string, value: string): () => void {
  const hadStyle = element.hasAttribute("style");
  const original = element.style.getPropertyValue(property);
  const priority = element.style.getPropertyPriority(property);
  element.style.setProperty(property, value, "important");
  return () => {
    if (original) element.style.setProperty(property, original, priority);
    else element.style.removeProperty(property);
    if (!hadStyle && !element.style.length) element.removeAttribute("style");
  };
}

function hasExternalRender(bubble: HTMLElement): boolean {
  return (
    !!bubble.closest(VOYAGER) ||
    Array.from(bubble.querySelectorAll(`.katex, ${VOYAGER}`)).some(
      (element) => !element.closest(OWN_UI),
    )
  );
}

export class UserBubbleController {
  private readonly observer = new MutationObserver((records) => this.onMutations(records));
  private readonly views = new Map<HTMLElement, BubbleView>();
  private readonly changed = new Set<HTMLElement>();
  private timer: number | undefined;
  private enabled = false;

  constructor(
    private readonly adapter: SiteAdapter,
    settings: MathQuoteSettings,
  ) {
    this.updateSettings(settings);
  }

  updateSettings(settings: MathQuoteSettings): void {
    if (this.enabled === settings.enableUserBubbleRender) return;
    this.enabled = settings.enableUserBubbleRender;
    if (this.enabled) {
      this.observer.observe(document.body, {
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ["data-voyager-rendered", "class"],
        subtree: true,
      });
      this.sync();
    } else {
      this.reset();
    }
  }

  destroy(): void {
    this.reset();
  }

  private onMutations(records: MutationRecord[]): void {
    let scan = false;
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target?.closest(OWN_UI)) continue;
      if (
        record.attributeName === "class" &&
        !target?.matches(".katex, .query-text, .query-text-line")
      )
        continue;
      if (
        record.type === "childList" &&
        [...record.addedNodes, ...record.removedNodes].every(
          (node) => node instanceof Element && node.matches(OWN_UI),
        )
      )
        continue;
      scan = true;
      for (let element = target; element; element = element.parentElement) {
        if (element instanceof HTMLElement && this.views.has(element)) this.changed.add(element);
      }
    }
    if (!scan || this.timer !== undefined) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      this.sync();
    }, 80);
  }

  private sync(): void {
    const candidates = new Set(this.adapter.findUserBubbles(document));
    for (const [bubble, view] of this.views) {
      if (
        !candidates.has(bubble) ||
        !view.host.isConnected ||
        this.changed.has(bubble) ||
        hasExternalRender(bubble)
      ) {
        this.removeView(bubble, view);
      }
    }
    this.changed.clear();
    for (const bubble of candidates) {
      if (this.views.has(bubble) || hasExternalRender(bubble)) continue;
      const rawText = this.adapter.extractUserBubbleRawText(bubble);
      if (hasMathSegments(rawText)) this.mountView(bubble, rawText);
    }
  }

  private mountView(bubble: HTMLElement, rawText: string): void {
    ensureLightDomKatexFonts();
    const host = document.createElement("div");
    const rendered = document.createElement("div");
    const toolbar = document.createElement("div");
    const toggle = document.createElement("button");
    const view: BubbleView = { rawText, host, rendered, toggle, restore: [] };

    host.dataset.mathQuoteUi = "user-bubble";
    rendered.className = "mq-bubble-rendered";
    rendered.id = "mq-bubble-rendered";
    toolbar.className = "toolbar";
    toggle.type = "button";
    toggle.setAttribute("aria-controls", rendered.id);
    toolbar.appendChild(toggle);
    const shadow = host.attachShadow({ mode: "open" });
    attachShadowStyles(shadow, STRUCTURAL_KATEX_CSS, BUBBLE_CSS);
    shadow.append(toolbar, rendered);
    renderTextWithMath(view.rawText, rendered);
    toggle.addEventListener("click", () => {
      if (this.views.get(bubble) !== view) return;
      this.showRendered(bubble, view, rendered.hasAttribute("hidden"));
    });

    bubble.appendChild(host);
    this.views.set(bubble, view);
    this.showRendered(bubble, view, true);
  }

  private showRendered(bubble: HTMLElement, view: BubbleView, show: boolean): void {
    view.rendered.hidden = !show;
    view.toggle.textContent = show ? "源码" : "渲染";
    view.toggle.setAttribute("aria-expanded", String(show));
    if (!show) {
      this.restoreOriginals(view);
      return;
    }

    // Bare text nodes have no style of their own. Leave them in place and shrink their line box.
    if (
      Array.from(bubble.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && node.textContent !== "",
      )
    ) {
      view.restore.push(
        overrideStyle(bubble, "font-size", "0"),
        overrideStyle(bubble, "line-height", "0"),
      );
    }
    for (const child of bubble.children) {
      if (child.matches(OWN_UI) || !("style" in child)) continue;
      child.setAttribute("data-mq-orig-hidden", "1");
      const restoreStyle = overrideStyle(child as StyledElement, "display", "none");
      view.restore.push(() => {
        child.removeAttribute("data-mq-orig-hidden");
        restoreStyle();
      });
    }
  }

  private restoreOriginals(view: BubbleView): void {
    for (const restore of view.restore.reverse()) restore();
    view.restore.length = 0;
  }

  private removeView(bubble: HTMLElement, view: BubbleView): void {
    this.views.delete(bubble);
    this.restoreOriginals(view);
    view.host.remove();
  }

  private reset(): void {
    this.enabled = false;
    this.observer.disconnect();
    if (this.timer !== undefined) window.clearTimeout(this.timer);
    this.timer = undefined;
    this.changed.clear();
    for (const [bubble, view] of this.views) this.removeView(bubble, view);
  }
}
