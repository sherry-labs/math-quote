import type { SiteAdapter } from "../adapters/site-adapter";
import { extractSelectionFromRange, type MathQuoteSettings } from "../core";
import { attachShadowStyles } from "./katex-styles";

const LABEL = "引用到输入框";
const EDITABLE = 'input, textarea, [contenteditable]:not([contenteditable="false"])';

const BUTTON_CSS = `
  :host {
    position: fixed;
    z-index: 2147483640;
    color-scheme: light dark;
  }
  :host([hidden]) { display: none; }
  button {
    font: 600 13px/1.3 system-ui, sans-serif;
    color: #fff;
    background: #2459bd;
    border: 1px solid transparent;
    border-radius: 8px;
    padding: 8px 12px;
    white-space: nowrap;
    cursor: pointer;
    box-shadow: 0 3px 12px #0003;
  }
  button:hover { background: #1c4594; }
  button:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
  @media (prefers-color-scheme: dark) {
    button { color: #112c60; background: #b3cbff; }
    button:hover { background: #cadbff; }
  }
`;

export class QuoteController {
  private readonly host = document.createElement("div");
  private readonly button = document.createElement("button");
  private readonly listeners = new AbortController();
  private frame: number | undefined;
  private dismissedRange: Range | undefined;
  private selecting = false;
  private suppressNextClick = false;

  constructor(
    private readonly adapter: SiteAdapter,
    private settings: MathQuoteSettings,
  ) {
    this.host.dataset.mathQuoteUi = "quote-button";
    this.host.hidden = true;
    this.button.type = "button";
    this.button.textContent = LABEL;
    const shadow = this.host.attachShadow({ mode: "open" });
    attachShadowStyles(shadow, BUTTON_CSS);
    shadow.appendChild(this.button);
    document.body.appendChild(this.host);

    const { signal } = this.listeners;
    document.addEventListener("mousedown", this.onMouseDown, { signal });
    document.addEventListener("mouseup", this.onMouseUp, { signal });
    document.addEventListener("click", this.onClickOutside, { signal });
    document.addEventListener("keyup", this.schedule, { signal });
    document.addEventListener("selectionchange", this.onSelectionChange, { signal });
    document.addEventListener("copy", this.fixCopy, { signal });
    window.addEventListener("scroll", this.schedule, { capture: true, passive: true, signal });
    window.addEventListener("resize", this.schedule, { passive: true, signal });
    this.button.addEventListener("mousedown", (event) => event.preventDefault(), { signal });
    this.button.addEventListener("click", this.insertQuote, { signal });
    this.schedule();
  }

  updateSettings(settings: MathQuoteSettings): void {
    this.settings = settings;
    if (!settings.enableQuoteButton) this.host.hidden = true;
    else this.schedule();
  }

  destroy(): void {
    this.listeners.abort();
    if (this.frame !== undefined) window.cancelAnimationFrame(this.frame);
    this.host.remove();
  }

  private selectionRange(): Range | undefined {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return;
    const range = selection.getRangeAt(0);
    const nodes = [range.startContainer, range.endContainer, range.commonAncestorContainer];
    if (nodes.every((node) => this.adapter.isInsideAssistantMessage(node))) return range;
  }

  private readonly schedule = (): void => {
    if (!this.settings.enableQuoteButton || this.frame !== undefined) return;
    this.frame = window.requestAnimationFrame(() => {
      this.frame = undefined;
      this.updatePosition();
    });
  };

  private updatePosition(): void {
    const range = this.selectionRange();
    if (!range) this.dismissedRange = undefined;
    const dismissed = this.dismissedRange;
    if (
      this.selecting ||
      !this.settings.enableQuoteButton ||
      !range ||
      (dismissed &&
        range.compareBoundaryPoints(Range.START_TO_START, dismissed) === 0 &&
        range.compareBoundaryPoints(Range.END_TO_END, dismissed) === 0)
    ) {
      this.host.hidden = true;
      return;
    }
    this.dismissedRange = undefined;
    const rect = range.getBoundingClientRect?.();
    if (
      !rect ||
      rect.bottom <= 0 ||
      rect.top >= window.innerHeight ||
      rect.right <= 0 ||
      rect.left >= window.innerWidth ||
      !extractSelectionFromRange(range).text.trim()
    ) {
      this.host.hidden = true;
      return;
    }
    this.host.hidden = false;
    const button = this.host.getBoundingClientRect();
    const left = Math.max(
      8,
      Math.min(rect.right - button.width, window.innerWidth - button.width - 8),
    );
    const above = rect.top - button.height - 8;
    const top = Math.max(
      8,
      Math.min(above >= 8 ? above : rect.bottom + 8, window.innerHeight - button.height - 8),
    );
    this.host.style.left = `${left}px`;
    this.host.style.top = `${top}px`;
  }

  private readonly onMouseDown = (event: MouseEvent): void => {
    if (event.composedPath().includes(this.host)) return;
    this.selecting = true;
    this.suppressNextClick = false;
    if (!this.host.hidden) {
      this.dismissedRange = this.selectionRange()?.cloneRange();
      this.host.hidden = true;
    }
  };

  private readonly onSelectionChange = (): void => {
    if (this.selecting) return;
    this.schedule();
  };

  private readonly onMouseUp = (event: MouseEvent): void => {
    if (event.composedPath().includes(this.host)) {
      this.selecting = false;
      return;
    }
    const wasSelecting = this.selecting;
    this.selecting = false;
    if (wasSelecting) {
      const range = this.selectionRange();
      const dismissed = this.dismissedRange;
      const sameAsDismissed = Boolean(
        range &&
          dismissed &&
          range.compareBoundaryPoints(Range.START_TO_START, dismissed) === 0 &&
          range.compareBoundaryPoints(Range.END_TO_END, dismissed) === 0,
      );
      if (range && !sameAsDismissed) {
        this.suppressNextClick = true;
        window.setTimeout(() => {
          this.suppressNextClick = false;
        }, 0);
      }
    }
    this.schedule();
  };

  private readonly onClickOutside = (event: MouseEvent): void => {
    if (event.composedPath().includes(this.host)) return;
    if (this.suppressNextClick) {
      this.suppressNextClick = false;
      return;
    }
    if (this.host.hidden) return;
    this.dismissedRange = this.selectionRange()?.cloneRange();
    this.host.hidden = true;
  };

  private readonly insertQuote = (): void => {
    if (!this.settings.enableQuoteButton || this.host.hidden) return;
    const range = this.selectionRange();
    const editor = this.adapter.getComposerEditor();
    if (!range || !editor) return;
    const { text } = extractSelectionFromRange(range, {
      asBlockquote: this.settings.quoteAsBlockquote,
    });
    if (!text || !this.adapter.insertQuoteIntoComposer(editor, text)) return;
    // Insertion may move the browser selection into the composer. Keep its typing caret.
    const selection = window.getSelection();
    if (selection && !editor.contains(selection.anchorNode)) selection.removeAllRanges();
    this.host.hidden = true;
  };

  private readonly fixCopy = (event: ClipboardEvent): void => {
    if (!this.settings.enableCopyFix || event.defaultPrevented || !event.clipboardData) return;
    if (event.target instanceof Element && event.target.closest(EDITABLE)) return;
    const range = this.selectionRange();
    if (!range) return;
    const common = range.commonAncestorContainer;
    const element = common instanceof Element ? common : common.parentElement;
    if (
      element?.closest(EDITABLE) ||
      Array.from(element?.querySelectorAll(EDITABLE) ?? []).some((node) =>
        range.intersectsNode(node),
      )
    )
      return;

    const quote = extractSelectionFromRange(range, { asBlockquote: false });
    if (!quote.text || (!quote.hasRestoredListNumbers && !quote.formulaCount)) return;
    event.clipboardData.setData("text/plain", quote.text);
    event.preventDefault();
  };
}
