# Milestone 2 — Independent Verification & Real Chromium E2E Review (`06-m2-review.md`)

- **Codex Task ID**: `20261204-171249-ec7223` (`gpt-6.2-sol`, `effort=high`, `workspace-write`)
- **Verdict**: **PASS** (with 2 real-Chromium integration bugs caught and fixed during Gemini's Playwright E2E verification)

## Real-Browser Bugs Caught & Fixed by Independent E2E Verification

1. **Chromium MV3 UTF-8 Non-Character Rejection (`vite.config.ts`)**:
   - Loading `dist/` into real Chromium 159 via `Extensions.loadUnpacked` failed with: *"Could not load file 'content.js' for content script. It isn't UTF-8 encoded."*
   - Root cause: Vite 8 / Rolldown minifier unescaped `\uffff` inside bundled KaTeX regexes into literal Unicode non-character `U+FFFF`, which Chromium's `base::IsStringUTF8()` rejects.
   - Fix: Added post-minify `chromeUtf8SafePlugin()` (`generateBundle`) in `vite.config.ts` to re-escape `[\uFDD0-\uFDEF\uFFFE\uFFFF]` to `\uXXXX`.
2. **Floating Quote Button Vanishing After Real Mouse Drag (`src/extension/quote-button.ts`)**:
   - Real mouse drag selection (`mousedown` -> `mousemove` -> `mouseup` -> synthesized `click`) triggered `dismissOutside` on the trailing `click`, immediately hiding the `"引用到输入框"` button.
   - Fix: Added drag-aware `selecting` / `suppressNextClick` handling in `QuoteController` (keeps button hidden mid-drag, shows cleanly on `mouseup`, ignores trailing drag-end `click`, preserves outside-click dismissal) + unit regression test in `tests/unit/extension-ui.test.ts`.

## Verification Results

- **Security / Trusted Types Audit** (`rg` on `src/`): `0` matches for `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `DOMParser`, `eval(`, `new Function`.
- `pnpm typecheck`: Passed (`0` errors).
- `pnpm test`: `9/9` test files, `94/94` Vitest unit tests passed.
- `pnpm lint`: Biome passed `34` files with `0` errors.
- `pnpm build`: Clean MV3 output in `dist/` (`content.js` 310.47 KB, `popup/`, `manifest.json`, 20 local KaTeX `.woff2` fonts).
- **Playwright Offline Chromium E2E** (`tests/e2e/verify_extension.py`): Loaded real unpacked `dist/` into Chromium 159 against strict `require-trusted-types-for 'script'` CSP mock Gemini page — **all 7 acceptance suites passed with 0 console errors, 0 page errors, and 0 failed requests**.
