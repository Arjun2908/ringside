import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 60_000, env: { RINGSIDE_DATA_DIR: "memory", APP_SECRET: "test-secret-test-secret-test-secret-0123456789", OURA_CLIENT_ID: "client", OURA_CLIENT_SECRET: "shh" } },
});
