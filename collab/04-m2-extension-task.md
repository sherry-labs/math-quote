# Milestone 2 Task Brief — Chrome / Edge MV3 Extension Integration

## 1. Goal & Context

Milestone 1 (`src/core/`) is complete and verified (66/66 Vitest tests passing).  
Now implement the complete **Manifest V3 extension layer** (`src/adapters/gemini-adapter.ts`, `src/extension/*`, `src/popup/*`) wiring our platform-agnostic core engine to **Gemini Web (`https://gemini.google.com`)**.

Read `DESIGN.md`, `src/core/index.ts`, `src/adapters/site-adapter.ts`, `manifest.json`, and `vite.config.ts` first.

### Local Tool Paths (Background Codex Sandbox)

```powershell
$env:PATH = "D:\AI\tools\Node.js;D:\AI\tools\pnpm;D:\AI\tools\Biome;$env:PATH"
pnpm typecheck
pnpm test
pnpm lint
pnpm build
```

Do **not** install new npm packages.

---

## 2. Hard Red Lines (Non-Negotiable)

1. **Zero takeover of native composer**: Never replace, wrap, or mutate `<rich-textarea>` / `.ql-editor` while typing. Preserve Chinese IME (`isComposing`), native `Ctrl+Z` Undo, image upload/dropzone, and Enter/Shift+Enter shortcuts.
2. **Zero tampering with submitted prompt**: Never alter what gets submitted to Gemini; the native editor always sends pure raw LaTeX text.
3. **Zero CSP / Trusted Types violations**:
   - **ZERO `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `DOMParser` HTML sinks, `eval`, or `new Function`** anywhere in `src/`.
   - All DOM nodes created via `document.createElement` / `textContent` / `appendChild` / `replaceChildren`.
   - All CSS injected via `style.textContent = ...` or `CSSStyleSheet.prototype.replaceSync` + `shadowRoot.adoptedStyleSheets`.
   - All KaTeX rendering via `src/core/katex-renderer.ts` (`katex.render`).
   - Local `.woff2` fonts only (`chrome.runtime.getURL("assets/katex/fonts/...")`).

---

## 3. Concrete Modules to Implement

### 3.1 `src/adapters/gemini-adapter.ts`
Implement `class GeminiAdapter implements SiteAdapter`:
- `readonly id = "gemini"`.
- `matches(url: URL)`: returns `true` when `url.hostname === "gemini.google.com"`.
- `isInsideAssistantMessage(node: Node)`:
  - Resolves `Element` from `node`.
  - Returns `false` if inside `rich-textarea`, `.ql-editor`, `[contenteditable="true"]`, `user-query`, `[data-testid="user-query"]`, `[data-test-id="user-query"]`, or any `[data-math-quote-ui]` element.
  - Returns `true` if inside `model-response, [data-testid="model-response"], [data-test-id="model-response"], message-content.model-response-text, .model-response-text, .response-content .markdown`.
- `getComposerEditor()`:
  - Checks selectors in priority order (verified on live `gemini.google.com/app`):
    1. `rich-textarea div.ql-editor[contenteditable="true"]`
    2. `rich-textarea [contenteditable="true"][role="textbox"]`
    3. `div.ql-editor[contenteditable="true"][role="textbox"]`
    4. `div[contenteditable="true"][role="textbox"]`
- `getComposerAnchor()`:
  - Checks selectors in priority order (verified on live `gemini.google.com/app`):
    1. `div.input-area[data-node-type="input-area"]`
    2. `input-area-v2`
    3. `fieldset.input-area-fieldset`
    4. `rich-textarea`
    5. fallback to `getComposerEditor()`.
- `getComposerText(editor: HTMLElement)`:
  - Non-mutating read of Quill editor text.
  - If `editor.classList.contains("ql-blank")` and trimmed text is empty, returns `""`.
  - If direct `<p>` children exist (standard Quill layout), join each `<p>`'s text (`""` for empty `<p><br></p>`) with `\n`.
  - Otherwise read `editor.innerText ?? editor.textContent ?? ""` normalized with `\n`.
- `insertQuoteIntoComposer(editor: HTMLElement, text: string)`:
  - Focus `editor`.
  - Compute spacing: if existing composer text is non-empty and does not end with `\n`, prefix with `\n\n`; append `\n\n` after `text` so the user can immediately type their follow-up question below.
  - If the current `window.getSelection()` is not inside `editor`, place a collapsed caret at the end of `editor`.
  - Primary insertion path: `document.execCommand("insertText", false, payload)` (preserves native browser `Ctrl+Z` undo stack, IME state, and Quill input events).
  - Fallback path (only if `execCommand` returns `false` or leaves editor text unchanged, e.g., in jsdom): append `<p>` elements created via pure DOM (`document.createElement("p")`, `textContent`) and dispatch `new InputEvent("input", { bubbles: true, inputType: "insertText", data: payload })` (falling back to `new Event("input", { bubbles: true })` if `InputEvent` construction fails).
  - Return `true` on success.
- `findUserBubbles(root: ParentNode)`:
  - Query `user-query .query-text, [data-testid="user-query"] .query-text, [data-test-id="user-query"] .query-text`.
  - Also check `user-query` elements that do not contain `.query-text` (avoiding duplicate nested elements).
- `extractUserBubbleRawText(bubble: HTMLElement)`:
  - Ignore any descendant with `[data-math-quote-ui]`.
  - If `.query-text-line` elements exist inside `bubble`, join their `textContent` with `\n`.
  - Otherwise walk direct non-UI text/children (preserving `<br>` and block `<p>` / `<div>` newlines).

### 3.2 `src/extension/settings.ts`
- Manage `MathQuoteSettings` with `DEFAULT_SETTINGS`:
  - `loadSettings(): Promise<MathQuoteSettings>`
  - `saveSettings(patch: Partial<MathQuoteSettings>): Promise<MathQuoteSettings>`
  - `subscribeSettings(listener: (settings: MathQuoteSettings) => void): () => void`
- Use `chrome.storage.sync` with graceful fallback to `chrome.storage.local` (and safe no-op defaults when `chrome.storage` is undefined in tests).

### 3.3 `src/extension/katex-styles.ts`
- Import raw KaTeX CSS via `import rawKatexCss from "katex/dist/katex.min.css?raw";`.
- Export pure helpers (unit-testable!):
  - `extractFontFaceCss(katexCss: string, resolveFontUrl: (filename: string) => string): string`
    - Extracts all `@font-face { ... }` blocks and rewrites their `src:` to ONLY load the `.woff2` file via `resolveFontUrl("KaTeX_...woff2")` with `format("woff2")` (dropping `.woff` and `.ttf` fallback URLs so zero 404s happen).
  - `stripFontFaceRules(katexCss: string): string`
    - Removes `@font-face { ... }` blocks from KaTeX CSS so Shadow DOM stylesheets contain pure structural KaTeX rules without broken relative `url(fonts/...)` references.
  - `ensureLightDomKatexFonts(doc?: Document): void`
    - Idempotently injects `<style id="math-quote-katex-fonts">` into `doc.head` (via `style.textContent = ...`, zero `innerHTML`) using `chrome.runtime.getURL("assets/katex/fonts/" + filename)` (or relative fallback in non-extension tests).
  - `attachShadowStyles(shadowRoot: ShadowRoot, ...cssChunks: string[]): void`
    - Uses `CSSStyleSheet.prototype.replaceSync` + `shadowRoot.adoptedStyleSheets` when supported, falling back to `<style>.textContent` inside `shadowRoot` (jsdom-compatible, zero `innerHTML`).

### 3.4 `src/extension/quote-button.ts`
Implement `class QuoteController`:
- Manages:
  1. **Floating Shadow DOM button** (`div[data-math-quote-ui="quote-button"]`, mounted on `document.body`, `position: fixed`, high `z-index: 2147483640`):
     - Shown on `mouseup` / `keyup` / `selectionchange` (debounced cleanly) when `settings.enableQuoteButton` is true, selection is non-collapsed, inside an AI response (`adapter.isInsideAssistantMessage`), and `extractSelectionFromRange(range)` yields non-empty text.
     - Button label: `"引用到输入框"` (with optional compact indicator if formulas or restored list numbers are present).
     - On `mousedown`: `event.preventDefault()` so clicking never collapses the user's selection!
     - On `click`: extracts via `extractSelectionFromRange(range, { asBlockquote: settings.quoteAsBlockquote })`, inserts into `adapter.getComposerEditor()` via `adapter.insertQuoteIntoComposer(...)`, clears selection, and hides the button.
     - Hides automatically when selection collapses, user clicks outside, or viewport scrolls far away.
  2. **Optional `Ctrl+C` clipboard correction** (`document` `"copy"` event):
     - Active only when `settings.enableCopyFix` is true, selection is non-collapsed, inside an AI response (`adapter.isInsideAssistantMessage`), and NOT inside any editable element.
     - Extracts via `extractSelectionFromRange(range, { asBlockquote: false })`.
     - Only intercepts (`e.preventDefault()` + `e.clipboardData.setData("text/plain", extracted.text)`) when `extracted.text` is non-empty AND (`extracted.hasRestoredListNumbers || extracted.formulaCount > 0`).
- Supports `updateSettings(settings)` and `destroy()`.

### 3.5 `src/extension/preview-strip.ts`
Implement `class PreviewStripController`:
- Mounts a Shadow DOM host (`div[data-math-quote-ui="preview-strip"]`) directly on `document.body` (outside Gemini's Angular input tree!).
- Attaches structural KaTeX CSS (`stripFontFaceRules(rawKatexCss)`) + clean, modern, light/dark-aware preview bar CSS inside Shadow DOM.
- Anchoring:
  - Tracks `adapter.getComposerAnchor()` via `ResizeObserver` + `window` `resize` / `scroll` (using `requestAnimationFrame` throttling).
  - Positions flush above the send bar (`position: fixed`, aligned `left` and `width` to anchor's `getBoundingClientRect()`, `bottom: window.innerHeight - rect.top + 8px`, clamped safely within viewport).
- Composer observation:
  - Attaches lightweight passive listeners (`input`, `keyup`, `paste`, `compositionstart`, `compositionend`) + `MutationObserver` on the composer editor (re-attaching gracefully when Gemini SPA navigates between chats!).
  - **Strict IME safety**: tracks `isComposing`. While `isComposing === true`, skips updating/reading so Chinese IME composition is never interrupted; updates immediately on `compositionend`.
- Rendering & Visibility:
  - Auto-hides (`display: none`) whenever `settings.enablePreviewBar === false`, no composer is visible, or `!hasMathSegments(text)`.
  - When math is present: displays header (`"KaTeX 实时预览"` + formula count badge + `"折叠"` / `"展开"` toggle button) and scrollable body (`max-height: 220px`) rendered via `renderTextWithMath(text, bodyEl)`.
  - Uses `ensureLightDomKatexFonts()` so local `.woff2` fonts render cleanly inside Shadow DOM.
- Supports `updateSettings(settings)`, `syncNow()`, and `destroy()`.

### 3.6 `src/extension/user-bubble.ts`
Implement `class UserBubbleController`:
- Observes user bubbles (`adapter.findUserBubbles(document)`) via `MutationObserver` (debounced cleanly so AI streaming never causes layout thrashing).
- **Voyager Coexistence Guard**:
  - Before processing any bubble, check if it already contains `.katex` outside `[data-math-quote-ui]` (or `[data-voyager-rendered]`). If so, skip it completely!
- When `settings.enableUserBubbleRender === true` and `hasMathSegments(rawText)`:
  - Stores exact `rawText` (read once before touching visibility) and keeps Gemini's original bubble children **completely untouched in the DOM** (never deletes or overwrites them).
  - Hides original child elements via a reversible marker (`data-mq-orig-hidden="1"` + inline `display: none` saving previous inline display value).
  - Mounts a Shadow DOM host (`div[data-math-quote-ui="user-bubble"]`) inside the bubble containing:
    - Rendered view (`div.mq-bubble-rendered`) built with `renderTextWithMath(rawText, renderedEl)` and structural KaTeX CSS.
    - Compact top-right / inline toggle button (`"源码"` when rendered, `"渲染"` when showing raw source).
  - Clicking `"源码"` restores the original untouched child elements and hides `div.mq-bubble-rendered` while keeping the `"渲染"` toggle button visible so the user can flip back and forth anytime!
- When `settings.enableUserBubbleRender` is toggled to `false` (via popup live change) or `destroy()` is called:
  - Cleanly removes all `[data-math-quote-ui="user-bubble"]` hosts and restores every hidden original child element!

### 3.7 `src/extension/content.ts`
- Main MV3 content script entry:
  - Guard against double-injection (`window.__MATH_QUOTE_INITIALIZED__`).
  - Select matching `SiteAdapter` (`GeminiAdapter`).
  - Call `ensureLightDomKatexFonts()`.
  - Load settings via `loadSettings()`, instantiate `QuoteController`, `PreviewStripController`, and `UserBubbleController`.
  - Subscribe to live settings updates via `subscribeSettings(...)`.

### 3.8 `src/popup/index.html`, `src/popup/popup.css`, `src/popup/popup.ts`
- Clean, compact (~320px wide), accessible popup UI supporting light & dark mode (`prefers-color-scheme`):
  - Header: `math-quote` + `v0.1.0` + subtitle `"Gemini 数学引用与公式预览"`.
  - 5 independent toggle switches (checkboxes styled as clean switches) bound to `loadSettings()` / `saveSettings()`:
    1. 选区浮钮「引用到输入框」(`enableQuoteButton`)
    2. `Ctrl+C` 复制自动修正编号与公式 (`enableCopyFix`)
    3. 发送栏贴边 KaTeX 实时预览条 (`enablePreviewBar`)
    4. 用户提问气泡 KaTeX 渲染 (`enableUserBubbleRender`) — sub-label `"已由 Voyager 渲染的气泡将自动跳过"`
    5. 引用插入为 Markdown 引用块 `>` (`quoteAsBlockquote`)
  - All popup DOM logic uses pure DOM APIs (zero `innerHTML`).

---

## 4. Unit Tests to Add (`tests/unit/`)

Add thorough jsdom unit tests covering:
- `tests/unit/gemini-adapter.test.ts`:
  - Matches `gemini.google.com`, rejects other hosts.
  - Correctly distinguishes `model-response` vs `user-query` vs `.ql-editor` vs `[data-math-quote-ui]`.
  - Finds live-like composer editor & anchor (`div.input-area[data-node-type="input-area"]`).
  - Reads multi-line Quill `<p>` composer text without mutation.
  - `insertQuoteIntoComposer` appends cleanly and dispatches input events.
  - Finds user bubbles and extracts raw text from `.query-text-line`.
- `tests/unit/katex-styles.test.ts`:
  - `extractFontFaceCss` keeps only `.woff2` rules rewritten via `resolveFontUrl`.
  - `stripFontFaceRules` removes all `@font-face` blocks while preserving `.katex` layout rules.
- `tests/unit/extension-ui.test.ts`:
  - `PreviewStripController`: hidden on plain text, shown on DTFT/fraction/sum/integral formulas, collapsible, pauses during IME (`compositionstart` -> `compositionend`), hidden when `enablePreviewBar` toggled off.
  - `QuoteController`: `Ctrl+C` copy event fixes DTFT item 2 partial selection (`2. ...`) while leaving plain text without list/math untouched; floating quote button inserts formatted quote into composer.
  - `UserBubbleController`: renders user bubble math into Shadow DOM, toggles cleanly between `"源码"` (original DOM restored) and `"渲染"`, skips bubbles already containing `.katex` (Voyager coexistence), and cleans up completely when disabled.

---

## 5. Verification & Expected Output Summary

Before finishing, run and ensure ALL pass with zero errors:
- `pnpm typecheck`
- `pnpm test`
- `pnpm lint`
- `pnpm build`
- Audit zero `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `DOMParser` in `src/`!

Write concise summary in `collab/05-m2-codex-output.md` listing modified/created files, commands & results, and any caveats for Playwright E2E / live Gemini review.
