import react from "@vitejs/plugin-react";
import { cpSync, createReadStream, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const folder = fileURLToPath(new URL("../samples/", import.meta.url));
/** The example files live once, in /samples of the repository. The app serves the same ones. */
const samples: Plugin = {
  name: "samples",
  configureServer(server) {
    server.middlewares.use("/samples", (request, reply, next) => {
      const name = readdirSync(folder).find((f) => `/${f}` === request.url?.split("?")[0]);
      if (!name?.endsWith(".csv")) return next();
      reply.setHeader("Content-Type", "text/csv");
      createReadStream(folder + name).pipe(reply);
    });
  },
  writeBundle({ dir }) {
    if (!existsSync(folder)) throw new Error("The folder samples is missing.");
    for (const f of readdirSync(folder)) if (/\.csv$|^LICENSE/.test(f)) cpSync(folder + f, `${dir}/samples/${f}`);
  },
};

// base "./" makes the site work in any folder, also on GitHub Pages.
export default defineConfig({
  base: "./",
  plugins: [react(), samples],
  worker: { format: "es" },
  server: { fs: { allow: [".."] }, port: 5181, strictPort: true, proxy: { "/api": "http://127.0.0.1:8000" } },
  test: { include: ["tests/**/*.test.ts"] },
});
