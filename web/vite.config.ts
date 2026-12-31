import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// base "./" makes the site work in any folder, also on GitHub Pages.
export default defineConfig({
  base: "./",
  plugins: [react()],
  worker: { format: "es" },
  server: { fs: { allow: [".."] }, port: 5181, strictPort: true, proxy: { "/api": "http://127.0.0.1:8000" } },
  test: { include: ["tests/**/*.test.ts"] },
});
