# math-quote — Architecture & Technical Design (`DESIGN.md`)

> Lightweight, open-source Chrome / Edge Manifest V3 extension for STEM users on web AI chat apps.  
> First-class target: **Gemini Web / PWA (`https://gemini.google.com`)**, with platform-agnostic core TypeScript modules ready for **ChatGPT** and **DeepSeek**.

---

## 1. Problem Statement & Core Closed Loop

STEM users reading AI-generated mathematical explanations frequently encounter three compounding friction points on Gemini Web:

1. **Broken selection & quoting of numbered lists with formulas**:
   - Selecting from the middle of item 2 (or across items 2–3) in an `<ol><li>` list drops the original list number (`2.`) or renumbers it to `1.`.
   - Native copy either drops LaTeX source or duplicates KaTeX's hidden MathML and visual HTML layers into garbled text.
2. **Blind LaTeX editing before sending**:
   - Users pasting or writing follow-up equations (`\frac`, `\sum`, `\int`) into Gemini's plain-text composer have no visual feedback until after sending.
   - Replacing or intercepting Gemini's native `<rich-textarea>` breaks Chinese IME composition, undo (`Ctrl+Z`), image upload, and Enter-to-send shortcuts.
3. **Unrendered LaTeX in sent user bubbles**:
   - After submission, Gemini displays the user's own prompt bubble as raw `$...$` / `$$...$$` source, making long mathematical follow-ups hard to read and review.

`math-quote` solves this entire loop with three focused capabilities:

1. **Accurate Selection Extraction (Original Numbering + Clean LaTeX)**  
   Walks the DOM `Range`, resolves outer `<ol>` + preceding `<li>` ordinal indices (respecting `start`, `value`, `reversed`, and nested lists), extracts pure `$...$` / `$$...$$` LaTeX without leaking any text outside the `Range`, and offers a floating **"引用到输入框"** button plus an optional `Ctrl+C` clipboard fixer.
2. **Docked Shadow DOM KaTeX Live Preview Strip**  
   Renders typeset math directly above the send bar **only when the composer contains LaTeX math**, auto-hides when no math is present, supports one-click collapse, and stays completely outside the native editor DOM.
3. **User Query Bubble Local KaTeX Rendering**  
   Renders formulas in submitted user bubbles using the same locally bundled KaTeX engine, provides a one-click **"源码 / 渲染"** toggle, and exposes per-feature switches in the extension popup (safe to coexist with Gemini Voyager).

---

## 2. Non-Negotiable Guardrails (Hard Red Lines)

1. **Zero takeover of native input**: Never replace, wrap, proxy, or mutate `<rich-textarea>` / `.ql-editor` during typing. Chinese IME (`compositionstart`/`compositionend`), native Undo/Redo (`Ctrl+Z`), drag-and-drop / clipboard image upload, and Enter/Shift+Enter shortcuts must remain 100% untouched.
2. **Zero tampering with outgoing prompt**: What gets submitted to Gemini is always the exact raw plain-text LaTeX string inside the native input box.
3. **Zero desktop binaries / zero bloat**: Pure browser MV3 extension; never touches any official desktop `.exe` or bundles an all-in-one productivity suite.
4. **Zero CSP / Trusted Types violations**:
   - **No `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `DOMParser` HTML sinks, `eval`, or `new Function`** anywhere in `src/`.
   - **No remote CDN scripts, CSS, or fonts**: KaTeX JS, CSS, and `.woff2` fonts are bundled locally inside the extension package.
   - All math rendering uses `katex.render(tex, el, options)` (pure DOM node construction).

---

## 3. Gemini Web DOM & CSP / Trusted Types Survey (Milestone 0 Findings)

Live read-only inspection of `https://gemini.google.com/app` (2026-12-04) established the following verified facts and adapter assumptions:

### 3.1 Verified Live Composer DOM (`https://gemini.google.com/app`)

```text
input-container.input-gradient-overlay
 └─ div.input-area-container
     ├─ file-drop-indicator[data-filedrop-id="chat-window-input-container"]
     └─ input-area-v2
         └─ div.input-area[data-node-type="input-area"]
             ├─ auto-suggest.open-upward
             └─ fieldset.input-area-fieldset
                 └─ div.text-input-field
                     ├─ div.leading-actions-wrapper  (upload/tools button)
                     ├─ div.text-input-field-main-area
                     │   └─ rich-textarea
                     │       └─ div.ql-editor[contenteditable="true"][role="textbox"]
                     │           └─ p
                     └─ div.trailing-actions-wrapper (model picker / mic / send)
```

**Design decision for the docked preview strip**:
- Mount the preview strip's Shadow DOM host directly under `document.body` (completely decoupled from Angular's `input-area-container` view tree and `xap-uploader-dropzone`).
- Track the bounding box of `div.input-area[data-node-type="input-area"]` (fallback chain: `input-area-v2`, `fieldset.input-area-fieldset`, `rich-textarea`) via `ResizeObserver` + viewport resize/scroll listeners, positioning the strip with `position: fixed` flush along the top edge (`bottom: window.innerHeight - rect.top + 8px`, matching `left` and `width`).
- This guarantees zero interference with Angular DOM reconciliation, file drop zones, and `.ql-editor` focus/IME state.

### 3.2 Verified KaTeX & Math DOM Patterns

Live `https://gemini.google.com/app` stylesheets confirm `.math-block`, `.math-block .katex-display`, `.math-block .katex`, and all 12 KaTeX font families (`KaTeX_AMS`, `KaTeX_Caligraphic`, `KaTeX_Fraktur`, `KaTeX_Main`, `KaTeX_Math`, `KaTeX_SansSerif`, `KaTeX_Script`, `KaTeX_Size1`–`KaTeX_Size4`, `KaTeX_Typewriter`).

Standard Gemini math wrappers & cross-platform fallbacks:
- **Inline math**: `<span class="math-inline" data-math="...">` containing `<span class="katex">` (with `.katex-mathml > math > semantics > annotation[encoding="application/x-tex"]` and `.katex-html[aria-hidden="true"]`).
- **Display/block math**: `<div class="math-block" data-math="...">` containing `<span class="katex-display"><span class="katex">...</span></span>`.
- **AI response containers**: `model-response`, `message-content`, `.markdown` (live signed-in verification to be double-checked in Milestone 2; all selectors isolated in `GeminiAdapter`).
- **User query bubbles**: `user-query`, `.query-text`, `.query-text-line`, `[data-test-id="user-query"]` (with multi-selector fallback in `GeminiAdapter`).

### 3.3 CSP, Trusted Types & Shadow DOM Font Strategy

- `gemini.google.com` enforces strict CSP (`default-src 'none'`, `style-src` reporting, Boq Trusted Types enforcement).
- **Zero HTML sinks**: Every UI element is constructed via `document.createElement` / `textContent` / `replaceChildren` / `appendChild`, and every equation is rendered via `katex.render(...)` (verified directly against bundled KaTeX source).
- **Shadow DOM font loading**: Chromium requires `@font-face` declarations to exist in document (light DOM) scope for custom fonts to resolve inside a Shadow Root. Therefore:
  1. Local KaTeX `.woff2` files are exposed in `manifest.json` under `web_accessible_resources` restricted to `https://gemini.google.com/*`.
  2. Content script injects a single idempotent `<style id="math-quote-katex-fonts">` into `document.head` (via `style.textContent = ...`) declaring `@font-face` rules pointing to `chrome.runtime.getURL("assets/katex/fonts/...")`.
  3. Structural KaTeX CSS (stripped of relative `url(...)` font paths so it never triggers broken relative requests) + preview bar CSS are attached exclusively inside the Shadow Root via `adoptedStyleSheets` (or Shadow `<style>.textContent`), ensuring complete style isolation from Gemini's CSS.

---

## 4. Modular Architecture

All core algorithms live in **platform-agnostic TypeScript modules** (`src/core/`) with zero Chrome Extension API dependencies and 100% offline Vitest + jsdom testability.

```text
math-quote/
├── DESIGN.md
├── ROADMAP.md
├── manifest.json                 # Chrome / Edge Manifest V3 source
├── package.json
├── tsconfig.json
├── vite.config.ts                # Multi-entry build (content, popup, assets)
├── vitest.config.ts              # jsdom unit test runner
├── biome.json                    # Formatter & linter config
├── src/
│   ├── core/                     # Platform-agnostic pure TS engine (no chrome.*)
│   │   ├── types.ts              # Shared types: ExtractedQuote, MathSegment, QuoteOptions, Settings
│   │   ├── math-extractor.ts     # Extract clean $ / $$ LaTeX from math DOM nodes
│   │   ├── list-numbering.ts     # Compute true <ol><li> ordinals (start, value, reversed, nested)
│   │   ├── range-extractor.ts    # DOM Range -> clean Markdown/LaTeX with preserved list numbers
│   │   ├── latex-parser.ts       # Tokenize user text into prose + inline/display math segments
│   │   └── katex-renderer.ts     # Trusted-Types-safe local KaTeX DOM renderer (zero innerHTML)
│   ├── adapters/                 # Site-specific DOM adapters
│   │   ├── site-adapter.ts       # SiteAdapter interface (extensible to ChatGPT / DeepSeek)
│   │   └── gemini-adapter.ts     # Gemini Web selectors, anchor lookup, safe text insertion
│   ├── extension/                # MV3 UI & lifecycle glue
│   │   ├── settings.ts           # chrome.storage.sync/local wrapper with defaults
│   │   ├── katex-styles.ts       # Light-DOM @font-face injector + Shadow-DOM KaTeX CSS loader
│   │   ├── quote-button.ts       # Floating Shadow DOM "引用到输入框" button + optional Ctrl+C hook
│   │   ├── preview-strip.ts      # Docked Shadow DOM KaTeX preview bar above composer
│   │   ├── user-bubble.ts        # MutationObserver for user query KaTeX rendering + source toggle
│   │   └── content.ts            # Main content script entry point
│   └── popup/                    # Extension popup UI (independent feature toggles)
│       ├── index.html
│       ├── popup.ts
│       └── popup.css
├── tests/
│   ├── fixtures/                 # Fixed regression HTML samples (DTFT, FFT, nested lists, edge cases)
│   ├── unit/                     # Offline Vitest unit tests
│   └── e2e/                      # Playwright offline mock Gemini page + automated verification
└── docs/
    └── screenshots/              # Before/After comparison screenshots (Native vs Voyager vs math-quote)
```

---

## 5. Core Algorithm Contracts (Platform-Agnostic `src/core/`)

### 5.1 Selection Range Extraction (`extractSelectionFromRange`)

```ts
export interface QuoteExtractionOptions {
  /** Wrap inline math with $...$ (default true) */
  inlineDelimiters?: [string, string];
  /** Wrap display math with $$...$$ (default ['$$\n', '\n$$']) */
  blockDelimiters?: [string, string];
  /** Format result as blockquote (> ...) or raw preserved list text */
  asBlockquote?: boolean;
}

export interface ExtractedQuote {
  /** Clean Markdown + LaTeX text ready for clipboard or composer insertion */
  text: string;
  /** Whether any ordered-list numbering was restored */
  hasRestoredListNumbers: boolean;
  /** Number of inline + display formulas extracted */
  formulaCount: number;
}
```

**Key behavioral invariants**:
1. **Strict Range Clipping**: Never include characters before `range.startOffset` or after `range.endOffset`, and never include unselected sibling elements.
2. **Atomic Math Nodes**: If a math node (`.math-block`, `.math-inline`, `[data-math]`, `.katex-display`, `.katex`) intersects the `Range` (even partially dragged across its visual spans), resolve its single raw LaTeX string in priority order:
   1. `data-math` attribute on the math container;
   2. `annotation[encoding="application/x-tex"]` textContent;
   3. Skip descending into `.katex-mathml` / `.katex-html` to guarantee zero duplicate garbled characters.
3. **Ordered List Number Restoration**:
   - For every `<li>` intersecting the `Range` whose parent is `<ol>`:
     - Calculate its 1-based ordinal taking into account `<ol start="k">`, `<ol reversed>`, and any explicit `<li value="m">` on preceding siblings or the item itself.
     - Prepend `<indent><ordinal>. ` to the item's extracted Range slice — **even when the selection starts in the middle of item 2** (e.g., dragging from a word/formula inside the 2nd `<li>` still emits `2. <selected slice>`).
   - For `<ul>` list items intersecting the `Range`, prepend `<indent>- `.
   - Nested lists indent by 2 spaces per nesting depth.
4. **Blockquote Formatting for "引用到输入框"**:
   - When inserting into the composer via the floating button, emit clean quoted context (e.g., blockquote lines `> 2. ...` followed by a blank line so the user can type their follow-up immediately below), while `Ctrl+C` clipboard correction preserves clean raw Markdown/LaTeX without forced `> ` prefix.

### 5.2 LaTeX Tokenizer for Preview & User Bubbles (`parseMathSegments`)

```ts
export type MathSegment =
  | { type: "text"; content: string }
  | { type: "inline-math"; raw: string; tex: string }
  | { type: "display-math"; raw: string; tex: string };
```

**Key rules**:
- Ignore math delimiters inside fenced code blocks (```` ```...``` ````) and inline code spans (`` `...` ``).
- Respect escaped dollar signs (`\$`).
- Support `$$...$$`, `\[...\]` as `display-math`, and `$...$` (single-line, non-empty, not flanked like currency `$5 and $10`), `\(...\)` as `inline-math`.
- Gracefully treat incomplete/unclosed delimiters while typing as plain text (never crash or flicker error red boxes prematurely; `throwOnError: false` on KaTeX).

### 5.3 Safe Native Composer Insertion (`GeminiAdapter.insertText`)

To uphold the hard red line (preserving IME, Undo, image attachments, and keyboard shortcuts):
1. Focus `.ql-editor`.
2. Place caret at end (or current selection inside editor if already focused).
3. Attempt `document.execCommand("insertText", false, text)` — in Chromium + Quill, this goes through the native browser edit pipeline, preserves `Ctrl+Z` undo history, and triggers Angular/Quill's native state updates cleanly.
4. Fallback (if `execCommand` returns `false`): construct `<p>` lines via pure DOM APIs and dispatch `new InputEvent("input", { bubbles: true, inputType: "insertText", data: text })`.

---

## 6. Fixed Regression Fixtures (Acceptance Standard #1)

All unit tests (Milestone 1) and Playwright E2E tests (Milestone 2) share two canonical HTML fixtures replicating Gemini's real `<ol><li>` + `.math-inline` / `.math-block` + `.katex` DOM:

1. **DTFT Forward & Inverse Transform (`dtft-fixture.html`)**:
   - `<ol>` with:
     - Item 1: DTFT 正变换 with inline `$x[n]$`, `$\omega$` and display `$$X(e^{j\omega}) = \sum_{n=-\infty}^{\infty} x[n] e^{-j\omega n}$$`.
     - Item 2: DTFT 反变换 with inline `$X(e^{j\omega})$`, `$[-\pi, \pi]$` and display `$$x[n] = \frac{1}{2\pi} \int_{-\pi}^{\pi} X(e^{j\omega}) e^{j\omega n} \, d\omega$$`.
   - Required test cases:
     - Partial drag starting mid-sentence inside item 2 -> preserves `2. `, extracts clean `$...$` / `$$...$$`, zero text from item 1 or unselected prefix/suffix of item 2.
     - Cross-item drag from late item 1 through part of item 2 -> preserves `1. ` and `2. `, zero leakage outside selection bounds.
2. **FFT Properties / Algorithm Steps (`fft-fixture.html`)**:
   - `<ol>` with 3+ items (e.g., Radix-2 DIT-FFT decomposition, butterfly operation with `$W_N^k = e^{-j\frac{2\pi}{N}k}$`, complexity `$O(N \log_2 N)$`), including nested sub-list and `<ol start="3">` edge cases.

---

## 7. Settings & Voyager Coexistence

Stored in `chrome.storage.sync` (graceful fallback to `chrome.storage.local`):

| Key | Default | Description |
| --- | --- | --- |
| `enableQuoteButton` | `true` | Show floating "引用到输入框" button on AI response selection |
| `enableCopyFix` | `true` | Automatically fix `Ctrl+C` clipboard output for selections inside AI responses |
| `enablePreviewBar` | `true` | Show docked Shadow DOM KaTeX preview strip above composer when math is present |
| `enableUserBubbleRender` | `true` | Render LaTeX formulas in sent user bubbles (skips bubbles already containing `.katex` for Voyager compatibility) |
| `quoteAsBlockquote` | `true` | Prefix inserted quotes with Markdown `> ` |

---

## 8. SiteAdapter Extensibility (ChatGPT / DeepSeek Ready)

```ts
export interface SiteAdapter {
  readonly id: "gemini" | "chatgpt" | "deepseek";
  matches(url: URL): boolean;
  isInsideAssistantMessage(node: Node): boolean;
  getComposerEditor(): HTMLElement | null;
  getComposerAnchor(): HTMLElement | null;
  getComposerText(editor: HTMLElement): string;
  insertQuoteIntoComposer(editor: HTMLElement, text: string): boolean;
  findUserBubbles(root: ParentNode): HTMLElement[];
  extractUserBubbleRawText(bubble: HTMLElement): string;
}
```

Adding ChatGPT or DeepSeek in v0.2+ only requires implementing a new `SiteAdapter` and adding its host match to `manifest.json` — zero changes to `src/core/` or the Shadow DOM UI components.
