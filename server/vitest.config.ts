import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: { DATA_DIR: "./data-test", ANTHROPIC_API_KEY: "", ANTHROPIC_AUTH_TOKEN: "" },
  },
});
