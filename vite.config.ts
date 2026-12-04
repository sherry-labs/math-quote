import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

function copyExtensionAssetsPlugin(rootDir: string): Plugin {
  return {
    name: "math-quote-copy-extension-assets",
    closeBundle() {
      const distDir = resolve(rootDir, "dist");
      mkdirSync(distDir, { recursive: true });

      // 1. Copy manifest.json
      copyFileSync(resolve(rootDir, "manifest.json"), resolve(distDir, "manifest.json"));

      // 2. Copy local KaTeX .woff2 fonts only (keeps extension compact & 100% offline)
      const katexFontsSrc = resolve(rootDir, "node_modules/katex/dist/fonts");
      const katexFontsDest = resolve(distDir, "assets/katex/fonts");
      mkdirSync(katexFontsDest, { recursive: true });
      if (existsSync(katexFontsSrc)) {
        for (const file of readdirSync(katexFontsSrc)) {
          if (file.endsWith(".woff2")) {
            copyFileSync(resolve(katexFontsSrc, file), resolve(katexFontsDest, file));
          }
        }
      }

      // 3. Copy icons if present
      const iconsSrc = resolve(rootDir, "public/icons");
      if (existsSync(iconsSrc)) {
        cpSync(iconsSrc, resolve(distDir, "icons"), { recursive: true });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const rootDir = import.meta.dirname;

  if (mode === "popup") {
    return {
      root: resolve(rootDir, "src/popup"),
      base: "./",
      build: {
        outDir: resolve(rootDir, "dist/popup"),
        emptyOutDir: true,
        sourcemap: false,
        target: "es2022",
      },
    };
  }

  // Default / content mode: self-contained IIFE content script + extension assets
  return {
    plugins: [copyExtensionAssetsPlugin(rootDir)],
    build: {
      outDir: resolve(rootDir, "dist"),
      emptyOutDir: true,
      sourcemap: false,
      target: "es2022",
      cssCodeSplit: false,
      rollupOptions: {
        input: resolve(rootDir, "src/extension/content.ts"),
        output: {
          format: "iife",
          entryFileNames: "content.js",
        },
      },
    },
  };
});
