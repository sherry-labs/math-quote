import type { SiteAdapter } from "../adapters/site-adapter";
import { hasMathSegments, type MathQuoteSettings, renderTextWithMath } from "../core";
import { attachShadowStyles, ensureLightDomKatexFonts, STRUCTURAL_KATEX_CSS } from "./katex-styles";

const PREVIEW_CSS = `
  :host {
    position: fixed;
    z-index: 2147483639;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    color-scheme: light dark;
    color: light-dark(#182231, #edf1fb);
    background: light-dark(#f8faff, #202633);
    border: 1px solid light-dark(#d6dfef, #4b566d);
    border-radius: 12px;
    box-shadow: 0 4px 16px #0002;
    font: 14px/1.5 system-ui, sans-serif;
  }
  :host([hidden]), [hidden] { display: none; }
  header {
    display: flex;
    flex: none;
    align-items: center;
    gap: 8px;
    padding: 5px 10px;
    border-bottom: 1px solid light-dark(#d6dfef, #4b566d);
    font-size: 12px;
  }
  header.collapsed { border-bottom: 0; }
  .count {
    padding: 0 6px;
    border-radius: 9px;
    color: light-dark(#234a93, #d5e2ff);
    background: light-dark(#e5edff, #354361);
  }
  button {
    margin-inline-start: auto;
    padding: 2px 7px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: light-dark(#234a93, #bdd1ff);
    font: inherit;
    cursor: pointer;
  }
  button:hover { background: light-dark(#e5edff, #354361); }
  button:focus-visible { outline: 2px solid Highlight; }
  .body {
    box-sizing: border-box;
    max-height: 220px;
    min-height: 0;
    overflow: auto;
    padding: 8px 10px;
    overflow-wrap: anywhere;
  }
  .mq-math-block { overflow-x: auto; }
  .mq-math-block .katex-display { margin: .55em 0; }
`;

export class PreviewStripController {
  private readonly host = document.createElement("div");
  private readonly header = document.createElement("header");
  private readonly badge = document.createElement("span");
  private readonly toggle = document.createElement("button");
  private readonly body = document.createElement("div");
  private readonly listeners = new AbortController();
  private readonly pageObserver: MutationObserver;
  private readonly editorObserver: MutationObserver;
  private readonly resizeObserver?: ResizeObserver;
  private editorListeners?: AbortController;
  private editor: HTMLElement | null = null;
  private anchor: HTMLElement | null = null;
  private isComposing = false;
  private collapsed = false;
  private text: string | undefined;
  private hasMath = false;
  private frame: number | undefined;
  private needsSync = false;

  constructor(
    private readonly adapter: SiteAdapter,
    private settings: MathQuoteSettings,
  ) {
    ensureLightDomKatexFonts();
    this.host.dataset.mathQuoteUi = "preview-strip";
    this.host.hidden = true;
    const shadow = this.host.attachShadow({ mode: "open" });
    attachShadowStyles(shadow, STRUCTURAL_KATEX_CSS, PREVIEW_CSS);

    const title = document.createElement("strong");
    title.textContent = "KaTeX 实时预览";
    this.badge.className = "count";
    this.toggle.type = "button";
    this.toggle.setAttribute("aria-controls", "mq-preview-body");
    this.body.id = "mq-preview-body";
    this.body.className = "body";
    this.header.append(title, this.badge, this.toggle);
    shadow.append(this.header, this.body);
    this.setCollapsed(false);
    document.body.appendChild(this.host);

    const { signal } = this.listeners;
    this.toggle.addEventListener("click", () => this.setCollapsed(!this.collapsed), { signal });
    window.addEventListener("resize", this.schedulePosition, { passive: true, signal });
    window.addEventListener("scroll", this.schedulePosition, {
      capture: true,
      passive: true,
      signal,
    });
    this.editorObserver = new MutationObserver(this.scheduleSync);
    this.pageObserver = new MutationObserver(() => {
      if (!this.editor?.isConnected || !this.anchor?.isConnected) this.scheduleSync();
    });
    this.pageObserver.observe(document.body, { childList: true, subtree: true });
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(this.schedulePosition);
    }
    this.syncNow();
  }

  updateSettings(settings: MathQuoteSettings): void {
    const changed = settings.enablePreviewBar !== this.settings.enablePreviewBar;
    this.settings = settings;
    if (changed) this.syncNow();
  }

  syncNow(): void {
    this.bindComposer();
    if (!this.settings.enablePreviewBar || !this.editor) {
      this.host.hidden = true;
      return;
    }
    if (!this.isComposing) {
      const text = this.adapter.getComposerText(this.editor);
      if (text !== this.text) {
        this.text = text;
        this.hasMath = hasMathSegments(text);
        if (this.hasMath) {
          const { formulaCount } = renderTextWithMath(text, this.body);
          this.badge.textContent = String(formulaCount);
          this.badge.setAttribute("aria-label", `${formulaCount} 个公式`);
        } else {
          this.body.replaceChildren();
        }
      }
    }
    this.position();
  }

  destroy(): void {
    this.listeners.abort();
    this.editorListeners?.abort();
    this.pageObserver.disconnect();
    this.editorObserver.disconnect();
    this.resizeObserver?.disconnect();
    if (this.frame !== undefined) window.cancelAnimationFrame(this.frame);
    this.host.remove();
  }

  private bindComposer(): void {
    const editor = this.adapter.getComposerEditor();
    const anchor = this.adapter.getComposerAnchor();
    if (anchor !== this.anchor) {
      this.resizeObserver?.disconnect();
      this.anchor = anchor;
      if (anchor) this.resizeObserver?.observe(anchor);
    }
    if (editor === this.editor) return;
    this.editorListeners?.abort();
    this.editorObserver.disconnect();
    this.editor = editor;
    this.isComposing = false;
    this.text = undefined;
    this.hasMath = false;
    if (!editor) return;

    this.editorListeners = new AbortController();
    const options = { passive: true, signal: this.editorListeners.signal };
    const onEdit = (event: Event) => {
      if ("isComposing" in event && event.isComposing === true) this.isComposing = true;
      if (!this.isComposing) this.scheduleSync();
    };
    for (const event of ["input", "keyup", "paste"]) {
      editor.addEventListener(event, onEdit, options);
    }
    editor.addEventListener(
      "compositionstart",
      () => {
        this.isComposing = true;
      },
      options,
    );
    editor.addEventListener(
      "compositionend",
      () => {
        this.isComposing = false;
        this.syncNow();
      },
      options,
    );
    this.editorObserver.observe(editor, { childList: true, characterData: true, subtree: true });
  }

  private readonly scheduleSync = (): void => {
    this.needsSync = true;
    this.schedulePosition();
  };

  private readonly schedulePosition = (): void => {
    if (this.frame !== undefined) return;
    this.frame = window.requestAnimationFrame(() => {
      this.frame = undefined;
      const needsSync = this.needsSync;
      this.needsSync = false;
      if (needsSync) this.syncNow();
      else this.position();
    });
  };

  private position(): void {
    if (
      !this.settings.enablePreviewBar ||
      !this.hasMath ||
      !this.editor?.isConnected ||
      !this.anchor?.isConnected ||
      this.editor.checkVisibility?.({ visibilityProperty: true }) === false
    ) {
      this.host.hidden = true;
      return;
    }
    const rect = this.anchor.getBoundingClientRect();
    const left = Math.max(0, rect.left);
    const width = Math.min(window.innerWidth, rect.right) - left;
    const top = Math.min(rect.top, window.innerHeight);
    const maxHeight = top - 16;
    if (width <= 0 || rect.height <= 0 || rect.top >= window.innerHeight || maxHeight < 34) {
      this.host.hidden = true;
      return;
    }
    this.host.style.left = `${left}px`;
    this.host.style.width = `${width}px`;
    this.host.style.bottom = `${window.innerHeight - top + 8}px`;
    this.host.style.maxHeight = `${maxHeight}px`;
    this.host.hidden = false;
  }

  private setCollapsed(collapsed: boolean): void {
    this.collapsed = collapsed;
    this.body.hidden = collapsed;
    this.toggle.textContent = collapsed ? "展开" : "折叠";
    this.toggle.setAttribute("aria-expanded", String(!collapsed));
    this.header.classList.toggle("collapsed", collapsed);
  }
}
