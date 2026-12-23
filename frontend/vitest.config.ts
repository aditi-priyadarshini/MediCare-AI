import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
  // testTimeout: whole-page form and accessibility tests take 3 to 5 s on a busy machine; the default is 5 s.
  test: { testTimeout: 20_000, environment: "jsdom", setupFiles: ["./tests/setup.ts"], globals: true, css: false },
});
