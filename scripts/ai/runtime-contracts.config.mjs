import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
export default defineConfig({
  resolve:{alias:{
    "@openadminjs/core":fileURLToPath(new URL("../../packages/core/src/index.ts",import.meta.url)),
    "@openadminjs/resource":fileURLToPath(new URL("../../packages/resource/src/index.ts",import.meta.url))
  }},
  test:{environment:"node",include:["src/**/*.test.ts"]}
});
