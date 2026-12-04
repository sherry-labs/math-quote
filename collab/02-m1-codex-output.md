Implemented the platform-agnostic TypeScript core and added offline DTFT and FFT regression tests using locally rendered KaTeX fixtures. The suite covers partial selections, original list numbering, atomic LaTeX extraction, quoted display math, and Trusted Types-safe rendering.

All four checks passed: `pnpm typecheck`, `pnpm test` (66 tests across 6 files), `pnpm lint`, and `pnpm build`. Vitest uses worker threads because the Windows sandbox blocked forked workers.

[Milestone 1 implementation and verification report](D:/AI/projects/math-quote/collab/02-m1-codex-output.md)