# math-quote

> Lightweight, open-source Chrome / Edge Manifest V3 browser extension for STEM users on web AI chats.  
> Delivers a complete closed loop on **Gemini Web / PWA**: **accurate numbered-list math quoting → docked Shadow DOM KaTeX preview → local KaTeX rendering in sent user bubbles**.

[English](README.en.md) · [简体中文](README.md) · [Architecture](DESIGN.md) · [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md)

---

## Why math-quote?

When reading mathematical derivations, signal processing, or algorithm explanations on Gemini Web, dragging to quote a numbered list with equations breaks in three places:

1. **Lost list numbers & garbled KaTeX copy**: Dragging from the middle of item 2 (or across items) inside an `<ol>` drops `2.` or resets it to `1.`, while KaTeX's hidden MathML and visual HTML layers duplicate into messy plain text.
2. **Blind LaTeX editing before sending**: Editing follow-up equations in the plain-text composer gives zero visual feedback for fractions, sums, or integrals—yet replacing Gemini's native `<rich-textarea>` breaks Chinese/CJK IME, `Ctrl+Z` Undo, and image uploads.
3. **Unrendered user bubbles**: Once sent, your own prompt bubble displays raw `$ ... $` / `$$ ... $$` LaTeX source.

`math-quote` solves all three cleanly without taking over the native composer or bundling a bloated productivity suite. The entire extraction/parsing/rendering core (`src/core/`) is **platform-agnostic TypeScript**, ready for future **ChatGPT** and **DeepSeek** adapters.

---

## Features

1. **Accurate Selection Extraction (Original Numbering + Clean LaTeX)**
   - Walks the DOM `Range` and outer `<ol>` / `<li>` siblings (supporting HTML `start`, `value`, `reversed`, and nested lists) to restore original numbering (`2.`) even on mid-item partial selections, with **zero text leakage outside the Range**.
   - Extracts clean `$...$` / `$$...$$` from `[data-math]` and `annotation[encoding="application/x-tex"]` without MathML/HTML duplication.
   - Provides a floating **"引用到输入框" (Quote to composer)** button plus optional automatic **`Ctrl+C`** clipboard correction.
2. **Docked Shadow DOM KaTeX Live Preview Strip**
   - Anchored flush above the send bar **only when the composer contains math**; auto-hides on plain text and supports one-click collapse/expand.
   - Mounted directly on `document.body` outside Angular's composer tree and pauses updates during active IME composition (`compositionstart` → `compositionend`), leaving IME, `Ctrl+Z`, drag-and-drop image upload, and keyboard shortcuts 100% native.
3. **Sent User Bubble KaTeX Rendering (Voyager-Friendly)**
   - **Zero tampering with outgoing prompts**: Gemini always receives the untouched raw LaTeX string.
   - Renders sent user bubbles locally with bundled KaTeX inside a Shadow Root, with a one-click **Source / Render** toggle that restores the original DOM verbatim.
   - Automatically skips bubbles already containing `.katex` (coexists safely with Gemini Voyager) and exposes 5 live switches in the popup.

---

## Comparison: Native Gemini vs. Voyager vs. math-quote

Tested on identical canonical **DTFT Forward/Inverse Transform (`1.` / `2.` with inline & display math)** regression fixtures (partial drag starting mid-sentence in Item 2):

![DTFT Item 2 Selection Comparison: Native Gemini vs. Voyager vs. math-quote](docs/screenshots/01-selection-comparison.png)

| Capability | Native Gemini | Gemini Voyager | math-quote v0.1.0 |
| --- | :---: | :---: | :---: |
| Preserve `2.` when selecting mid-way through Item 2 | ✗ Drops number | ✗ Not supported | ✓ Exact ordinal, zero bleed-in |
| Cross-item `1.` / `2.` + mixed prose & multi-formula quoting | ✗ MathML garble | △ Single-formula click copy | ✓ Floating quote button + `Ctrl+C` fix |
| Docked Shadow DOM KaTeX live preview above send bar | ✗ None | ✗ None | ✓ Local KaTeX, auto-hide, collapsible |
| Zero composer takeover (IME / Undo / image upload) | ✓ Native | ✓ | ✓ 100% untouched native composer |
| Sent user bubble KaTeX rendering + 1-click source toggle | ✗ Raw source | △ Built into suite | ✓ Local Shadow DOM + Voyager skip guard |
| Zero `innerHTML` (Trusted Types / strict CSP compliant) | — | — | ✓ Pure DOM `katex.render` only |

### Docked Live Preview Strip & User Bubble Rendering

![Docked KaTeX Live Preview Strip and Rendered User Bubble](docs/screenshots/02-preview-and-bubble.png)

### Popup Independent Toggles

![Extension Popup Toggles](docs/screenshots/03-popup-toggles.png)

---

## Installation (Chrome / Edge)

### Option 1: Release Zip
1. Download `math-quote-v0.1.0.zip` from Releases and unzip it.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted directory.
4. Open or reload `https://gemini.google.com/app`.

### Option 2: Build from Source
Requires `Node.js >= 22` and `pnpm >= 10`:

```bash
pnpm install
pnpm build
```

Then load the generated `dist/` folder as an unpacked extension.

---

## Privacy & Security

- **100% local & offline rendering**: KaTeX JS, CSS, and 20 `.woff2` fonts are bundled locally. Zero CDN requests, zero analytics, zero telemetry.
- **Minimal permissions**: Only `storage` (for user toggles) and `https://gemini.google.com/*`.
- **Strict Trusted Types compliance**: Zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `DOMParser` HTML sinks, or `eval` anywhere in `src/`. Verified in Chromium under `Content-Security-Policy: require-trusted-types-for 'script'`.

---

## Development & Verification

```bash
pnpm typecheck   # TypeScript strict checking
pnpm lint        # Biome formatting & linting
pnpm test        # Offline Vitest + jsdom unit tests (DTFT & FFT fixtures)
pnpm build       # Build dist/ (IIFE content.js + popup + local KaTeX woff2)
```

Offline Chromium E2E acceptance test (loads real unpacked `dist/` under strict Trusted Types CSP):

```bash
python tests/e2e/verify_extension.py
```

---

## License

[MIT](LICENSE)
