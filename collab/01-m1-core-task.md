# Milestone 1 Task Brief — Platform-Agnostic Core Engine & Offline Vitest Suite

## 1. Goal & Context

We are building **math-quote**, a lightweight open-source Chrome / Edge MV3 browser extension for STEM users on Gemini Web (`https://gemini.google.com`), with a **100% platform-agnostic TypeScript core engine** (`src/core/`) so ChatGPT and DeepSeek adapters can be added later without changing core logic.

Read `DESIGN.md` and `src/core/types.ts` first for architecture and interface context.

### Local Tool Paths (Important — Background Codex Sandbox)

Use these exact local Windows executables when running verification commands in PowerShell:

```powershell
$env:PATH = "D:\AI\tools\Node.js;D:\AI\tools\pnpm;D:\AI\tools\Biome;$env:PATH"
pnpm typecheck
pnpm test
pnpm lint
pnpm build
```

Do **not** install new npm packages — all dependencies (`katex`, `typescript`, `vite`, `vitest`, `jsdom`, `@types/*`) are already installed in `node_modules/`.

---

## 2. Concrete Requirements & Modules to Implement

Implement all core modules under `src/core/` (zero `chrome.*` API usage, zero DOM mutation of source nodes, **zero `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `DOMParser` HTML sinks** anywhere in `src/`):

### 2.1 `src/core/math-extractor.ts`
- Identify math root elements across Gemini and standard KaTeX DOMs:
  - Display math wrappers: `.math-block`, `[data-math-block]`, `.katex-display`
  - Inline math wrappers: `.math-inline`, `[data-math-inline]`, `[data-math]` (when not display), `.katex` (when not inside a display wrapper)
- Export helpers:
  - `isMathElement(el: Element): boolean`
  - `findOutermostMathRoot(node: Node, boundary?: Node | null): HTMLElement | null` — walks upward to return the outermost math wrapper (e.g., `.math-block` wrapping `.katex-display` wrapping `.katex`) so a formula is always treated as one atomic unit and never extracted twice.
  - `extractLatexFromMathElement(el: Element): { tex: string; display: boolean } | null`
    - Priority order:
      1. `data-math` or `data-tex` attribute on `el` (or closest math ancestor / descendant with `[data-math]`).
      2. `annotation[encoding="application/x-tex"]` textContent inside `.katex` / `.katex-mathml`.
    - Trim surrounding whitespace. Never fall back to raw concatenated `.katex-mathml` + `.katex-html` text (return `null` if no LaTeX source is found).
    - Determine `display: boolean` accurately (`.math-block`, `[data-math-block]`, `.katex-display`, or `display="block"` on `<math>`).

### 2.2 `src/core/list-numbering.ts`
- Export helpers:
  - `getOrderedListItemNumber(li: HTMLLIElement): number | null`
    - Returns `null` if `li.parentElement?.tagName !== "OL"`.
    - Computes the true HTML-spec ordinal for `li` within its parent `<ol>`:
      - Respects `<ol start="k">` (default `1`; when `ol.reversed` is true and no `start` attribute is explicitly set, default start equals the number of direct child `<li>` elements).
      - Respects `<ol reversed>` (decrements by 1 per direct child `<li>`).
      - Respects explicit `<li value="m">` on `li` or any preceding sibling `<li>` (only finite integers override the running counter).
  - `getListNestingDepth(li: HTMLLIElement, boundary?: Node | null): number`
    - Returns `0` for a top-level `<li>`, `1` for an `<li>` nested inside another `<li>`, etc.

### 2.3 `src/core/range-extractor.ts`
- Export `extractSelectionFromRange(range: Range, options?: QuoteExtractionOptions): ExtractedQuote`
- Also export `formatAsBlockquote(text: string): string`
- Strict behavioral invariants:
  1. **Zero leakage outside the `Range`**:
     - Never include text before `range.startOffset` or after `range.endOffset`.
     - Never include unselected sibling `<li>` items, even if a boundary sits right at offset `0` of the next `<li>` or at the end of a previous `<li>`.
     - Never include unselected prefix/suffix text within a partially selected `<li>`.
  2. **Original `<ol><li>` numbering restoration**:
     - If the selection is inside a single `<li>` of an `<ol>` — **including starting from the middle of item 2** — prepend `<indent><ordinal>. ` (e.g., `2. `) to the extracted slice of that item, and set `hasRestoredListNumbers: true`.
     - If the selection spans multiple `<li>` items (e.g., partial item 1 through partial item 2, or item 2 through item 3), restore each selected item's true original number (`1. `, `2. `, `3. `, respecting `start` / `value` / `reversed`).
     - For `<ul>` items intersecting the selection, prepend `<indent>- ` (does not count as ordered-list number restoration unless an `<ol>` item was restored).
     - Handle nested `<ol>` / `<ul>` inside `<li>` cleanly: indent nested items by 2 spaces per depth level, and never duplicate nested list content into the parent `<li>`'s own text.
  3. **Clean atomic LaTeX extraction**:
     - Whenever a math root intersects the `Range` (including when `startContainer` or `endContainer` falls inside `.katex-html` / `.katex-mathml` child spans), emit its single clean LaTeX wrapped with `inlineDelimiters` (default `["$", "$"]`) or `blockDelimiters` (default `["$$\n", "\n$$"]`), increment `formulaCount`, and skip descending into its internal KaTeX DOM.
     - Do not pull in an adjacent math element that is strictly outside the range boundary (e.g., range ends at offset 0 right before a math node, or starts at the very end of a math node).
  4. **Clean whitespace & block formatting**:
     - Preserve paragraph breaks and display math line breaks cleanly without trailing spaces or excessive blank lines (collapse 3+ consecutive newlines to 2).
     - When `options?.asBlockquote` is `true`, format output lines with `> ` (blank lines as `>`).
  5. **Non-mutating**: Never modify the input DOM or `Range`.

### 2.4 `src/core/latex-parser.ts`
- Export:
  - `parseMathSegments(input: string): MathSegment[]`
  - `hasMathSegments(input: string): boolean`
- Requirements:
  - Preserve fenced code blocks (```` ```...``` ```` and `~~~...~~~`) and inline code spans (`` `...` ``, multi-backtick `` ``...`` ``) untouched as `{ type: "text" }`.
  - Respect escaped `\$` as literal text (not math delimiters).
  - Recognize display math: `$$...$$` (single-line and multi-line) and `\[...\]` (single-line and multi-line).
  - **Quoted display math support**: When a multi-line `$$...$$` or `\[...\]` block appears inside Markdown blockquote lines (e.g., `> $$\n> x[n] = ...\n> $$`), strip the matching leading blockquote prefix (`^\s*>\s?`) from inner lines of `tex` so KaTeX renders the pure equation instead of literal `>` characters! Keep `raw` exact.
  - Recognize inline math:
    - `$...$` (single-line, non-empty, no space right after opening `$` or right before closing `$`, not currency like `$5` or `$5 and $10` where `$` precedes digits with currency phrasing — ensure `$1 + 2 = 3$`, `$x[n]$`, `$\omega$`, `$[-\pi, \pi]$`, `$O(N \log_2 N)$`, `$W_N^k = e^{-j\frac{2\pi}{N}k}$` all parse as inline math while `"The cost is $5 and $10 today"` stays plain text!).
    - `\(...\)` (non-empty).
  - Unclosed/incomplete delimiters (such as while the user is mid-typing) degrade gracefully to plain `text` segments without throwing.

### 2.5 `src/core/katex-renderer.ts`
- Export:
  - `renderMathToElement(tex: string, container: HTMLElement, displayMode: boolean): boolean`
  - `renderSegmentsToFragment(segments: readonly MathSegment[], doc?: Document): DocumentFragment`
  - `renderTextWithMath(text: string, container: HTMLElement): { formulaCount: number; hasMath: boolean }`
- Requirements:
  - Uses local `katex.render(tex, el, { displayMode, throwOnError: false, strict: false, trust: false })`.
  - **Strict Trusted Types compliance**: ZERO `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `DOMParser` HTML parsing. Use `document.createElement`, `textContent`, `appendChild`, and `replaceChildren`.
  - Wrap inline math in `<span class="mq-math-inline">` and display math in `<div class="mq-math-block">`.
  - Render plain text newlines cleanly (`<br>` or structured blocks) while preserving readable spacing.

### 2.6 `src/core/index.ts`
- Re-export all public functions and types cleanly from `src/core/`.

---

## 3. Fixed Regression Fixtures & Comprehensive Offline Vitest Suite

Create reusable HTML fixtures under `tests/fixtures/` (matching real Gemini Web DOM structure: `<div class="markdown">`, `<ol>`, `<li>`, `<span class="math-inline" data-math="...">` containing real KaTeX-rendered `.katex` DOM with `.katex-mathml` + `annotation[encoding="application/x-tex"]` + `.katex-html`, and `<div class="math-block" data-math="...">` containing `.katex-display > .katex`):

1. `tests/fixtures/math-fixtures.ts`:
   - Helper `createGeminiMathHtml(...)` that uses local `katex.render` to build authentic Gemini-like `.math-inline` and `.math-block` DOM trees (both with `data-math` AND a variant without `data-math` to test `annotation[encoding="application/x-tex"]` fallback).
   - **DTFT Regression Sample (`buildDtftFixture(doc)`)**:
     - `<ol>` with:
       - Item 1: DTFT 正变换 with inline `$x[n]$`, `$\omega$`, display `$$X(e^{j\omega}) = \sum_{n=-\infty}^{\infty} x[n] e^{-j\omega n}$$`.
       - Item 2: DTFT 反变换 with inline `$X(e^{j\omega})$`, `$[-\pi, \pi]$`, display `$$x[n] = \frac{1}{2\pi} \int_{-\pi}^{\pi} X(e^{j\omega}) e^{j\omega n} \, d\omega$$`.
   - **FFT Regression Sample (`buildFftFixture(doc)`)**:
     - `<ol>` with 3 items (Radix-2 DIT-FFT 偶奇分解, 蝶形运算 `$W_N^k = e^{-j\frac{2\pi}{N}k}$`, 复杂度 `$O(N \log_2 N)$`), plus nested sub-list and `<ol start="3">` / `<li value="5">` / `<ol reversed>` helpers.

2. Unit test files under `tests/unit/`:
   - `math-extractor.test.ts`
   - `list-numbering.test.ts`
   - `range-extractor.test.ts` — MUST explicitly cover:
     - DTFT partial selection starting mid-sentence in Item 2 (preserves `2. `, clean inline & display LaTeX, zero text from Item 1 or unselected prefix/suffix of Item 2).
     - DTFT cross-item selection from mid-Item-1 to mid-Item-2 (preserves `1. ` and `2. `, zero leakage outside Range).
     - Range starting or ending deep inside `.katex-html` visual span (extracts clean formula once without duplication).
     - Range ending right at boundary before an unselected `<li>` or math element (zero bleed-in).
     - FFT multi-item selection, nested list selection, `<ol start="3">`, `<li value="5">`, `<ol reversed>`, `<ul>` selection.
     - Fallback when `data-math` is absent (reads `annotation[encoding="application/x-tex"]`).
     - Blockquote formatting (`asBlockquote: true`) vs raw clipboard formatting (`asBlockquote: false`).
     - Non-list paragraph with inline + display math (`hasRestoredListNumbers: false`).
   - `latex-parser.test.ts` — inline `$...$`, `\(...\)`, block `$$...$$`, `\[...\]`, blockquote-prefixed multi-line `> $$...$$`, escaped `\$`, currency `$5 and $10`, inline code `` `$x$` ``, fenced code blocks, unclosed `$` while typing.
   - `katex-renderer.test.ts` — renders fractions (`\frac`), sums (`\sum`), integrals (`\int`), mixed prose + math, and verifies Trusted Types safety via `Object.defineProperty(container, "innerHTML", { set() { throw ... } })` (zero `innerHTML` calls!).

---

## 4. Constraints & Expected Output Summary

- Do not modify `manifest.json`, `vite.config.ts`, or `src/popup/*`.
- Keep all code clean, strictly typed (`tsc --noEmit`), and formatted cleanly under Biome (`pnpm lint`).
- Before finishing, run and verify:
  - `pnpm typecheck`
  - `pnpm test`
  - `pnpm lint`
  - `pnpm build`
- In your final summary (`collab/02-m1-codex-output.md`), concisely list:
  1. Files created/modified
  2. Exact test & check commands run and results
  3. Any design nuances or edge cases worth highlighting for review
