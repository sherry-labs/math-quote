import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    // Worker threads run in Windows sandboxes that block forked processes.
    pool: "threads",
    globals: true,
    include: ["tests/unit/**/*.test.ts"],
  },
});
