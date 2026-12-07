# math-quote — Development Roadmap (`ROADMAP.md`)

> Dual-AI workflow: **Gemini** (architecture, DOM/CSP research, task briefs, Playwright/live E2E verification, release packaging) + **Codex CLI** (platform-agnostic TypeScript core engine, MV3 extension modules, Vitest unit test suite).  
> Every milestone is independently verified and committed to Git upon passing all exit criteria.

---

## Milestone 0 — Architecture, DOM/CSP Survey & Project Scaffold

**Goal**: Establish technical foundations, verify Gemini Web DOM & CSP constraints, and create a working TypeScript + Vite + Vitest + Biome + local KaTeX build/test scaffold.

- [x] Verify local toolchain paths (`Node.js 24`, `pnpm 12`, `Biome 2.6`, `Playwright 1.65`, `gitleaks`, `actionlint`, `gh`).
- [x] Inspect live `https://gemini.google.com/app` DOM composer hierarchy, KaTeX stylesheet/font declarations, and CSP headers.
- [x] Author `DESIGN.md` and `ROADMAP.md`.
- [x] Initialize `package.json`, install TypeScript, Vite, Vitest, jsdom, KaTeX, `@types/chrome`, `@types/katex` via `pnpm`.
- [x] Verify bundled `katex.render` creates pure DOM nodes without `innerHTML` (Trusted Types safety check).
- [x] Configure `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `biome.json`, `manifest.json`, and smoke test.
- [x] Verify `pnpm typecheck`, `pnpm test`, `pnpm build`, and Biome check pass cleanly, then `git commit`.

---

## Milestone 1 — Platform-Agnostic Core Engine & Offline Vitest Suite

**Goal**: Implement and exhaustively unit-test the pure TypeScript core engine (`src/core/`) with zero Chrome API coupling.

- [x] Delegate core implementation & unit tests to Codex CLI (`collab/01-m1-core-task.md`):
  - `src/core/math-extractor.ts`: `[data-math]` + `annotation[encoding="application/x-tex"]` extraction, atomic math boundary handling, zero `.katex-mathml` / `.katex-html` duplication.
  - `src/core/list-numbering.ts`: `<ol>` ordinal calculation (`start`, `value`, `reversed`, nested `<ol>`/`<ul>`).
  - `src/core/range-extractor.ts`: DOM `Range` clipping + original list number restoration + clean `$...$` / `$$...$$` assembly.
  - `src/core/latex-parser.ts`: Robust LaTeX segment tokenizer (inline `$...$` / `\(...\)`, block `$$...$$` / `\[...\]`, code-span/code-block exclusion, currency/escaped `\$` handling).
  - `src/core/katex-renderer.ts`: Trusted-Types-safe `katex.render` wrapper producing pure DOM trees.
- [x] Build fixed regression fixtures (`tests/fixtures/`):
  - DTFT forward & inverse transform (`1.` / `2.` with inline + display math).
  - FFT algorithm steps & properties (`1.` / `2.` / `3.` with nested lists and `<ol start>`).
- [x] Independent Gemini verification: inspect `git diff`, run `pnpm test`, `pnpm typecheck`, Biome check, audit zero `innerHTML` usage, then `git commit`.

---

## Milestone 2 — MV3 Extension Integration, Playwright E2E & Live Gemini Verification

**Goal**: Wire the core engine into a complete Chrome/Edge MV3 extension and pass both automated Playwright verification and real Gemini Web manual testing.

- [x] Delegate MV3 adapter, content script UI, and popup implementation to Codex CLI (`collab/04-m2-extension-task.md`):
  - `src/adapters/gemini-adapter.ts`: Verified selectors for composer, AI responses, and user query bubbles + native Undo/IME-safe quote insertion.
  - `src/extension/katex-styles.ts`: Local `.woff2` `@font-face` light-DOM injection + Shadow DOM structural KaTeX CSS.
  - `src/extension/quote-button.ts`: Floating Shadow DOM "引用到输入框" button + optional `Ctrl+C` clipboard correction.
  - `src/extension/preview-strip.ts`: Docked Shadow DOM KaTeX live preview bar directly above the send bar (auto-hide when no math, collapsible, IME-safe).
  - `src/extension/user-bubble.ts`: User bubble local KaTeX rendering + one-click "源码 / 渲染" toggle + Voyager coexistence guard (skips existing `.katex`).
  - `src/popup/`: Lightweight settings popup with independent switches.
- [x] Automated Playwright offline verification (`tests/e2e/verify_extension.py`):
  - Realistic offline Gemini mock page with DTFT/FFT `<ol><li>` replies, Quill-like `contenteditable` composer with IME composition + Undo + file upload hooks, and user message bubbles.
  - Load unpacked built `dist/` MV3 extension in local Chromium via Playwright (`D:\AI\tools\Playwright`) and assert all 4 acceptance criteria programmatically + zero console/CSP errors.
- [ ] Real Gemini Web (`https://gemini.google.com`) manual integration check (Chinese IME, `Ctrl+Z`, image attachment, Enter send, raw prompt verification, user bubble toggle, Voyager coexistence).
- [x] Independent Gemini verification + `git commit`.

---

## Milestone 3 — Documentation, Comparison Evidence, Security Audit & v0.1.0 Release

**Goal**: Produce clear visual proof, bilingual documentation, CI/security verification, and package `v0.1.0`.

- [x] Capture side-by-side comparison screenshots using identical DTFT / FFT regression samples:
  - Native Gemini vs. Gemini Voyager vs. `math-quote` (selection quoting, docked preview bar, user bubble rendering + source toggle).
- [x] Write polished bilingual documentation (`README.md` + `README.en.md`), `LICENSE` (MIT), `CHANGELOG.md`, and `.github/workflows/ci.yml`.
- [x] Run full pre-release audit:
  - `gitleaks git --no-banner -v` (zero secrets across full Git history).
  - `actionlint .github/workflows/ci.yml` (zero workflow errors).
  - `pnpm typecheck`, `pnpm test`, `pnpm build`, Biome check, and Playwright E2E suite.
- [x] Package reproducible Chrome/Edge MV3 zip archive (`release/math-quote-v0.1.0.zip`) with `7za.exe`, tag `v0.1.0`, and commit Milestone 3.

---

## Future (Post-v0.1.0)

- `src/adapters/chatgpt-adapter.ts` (`chatgpt.com`)
- `src/adapters/deepseek-adapter.ts` (`chat.deepseek.com`)
- Chrome Web Store & Edge Add-ons store listing assets
