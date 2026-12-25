import { defineConfig } from "vitest/config";

// Integration tests: one real Postgres (Testcontainers) shared by all files,
// so files run one at a time to avoid stepping on each other's data.
export default defineConfig({
  test: {
    include: ["test/integration/**/*.test.ts"],
    globalSetup: ["./test/integration/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 180_000,
  },
});
