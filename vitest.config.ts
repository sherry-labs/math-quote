import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    // Worker threads run in Windows sandboxes that block forked processes.
    pool: "threads",
    globals: true,
    // Keep the actual font rules in the raw import for the stylesheet tests.
    css: { include: /katex\.min\.css\?raw$/ },
    include: ["tests/unit/**/*.test.ts"],
  },
});
