/// <reference lib="webworker" />
/** Loads Python (Pyodide) and our own core. The same files as on the server, not a copy in JavaScript. */
import type { Ask, Reply } from "./browser";

// A fixed version: a new one is only used after the comparison with the API was repeated.
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/";
const CORE = import.meta.glob<string>("../../../core/downtime/**/*.{py,yaml}", { query: "?raw", import: "default", eager: true });
interface Python {
  loadPackage(names: string[]): Promise<unknown>;
  FS: { mkdirTree(path: string): void; writeFile(path: string, text: string): void };
  runPython(code: string): unknown;
}
type Door = (action: string, question: string, text: string) => string;

async function load(): Promise<Door> {
  const { loadPyodide } = await import(/* @vite-ignore */ `${PYODIDE}pyodide.mjs`);
  const python: Python = await loadPyodide({ indexURL: PYODIDE });
  await python.loadPackage(["numpy", "pandas", "pyyaml"]);
  for (const [path, text] of Object.entries(CORE)) {
    const to = `/core/${path.split("/core/")[1]}`;
    python.FS.mkdirTree(to.slice(0, to.lastIndexOf("/")));
    python.FS.writeFile(to, text);
  }
  return python.runPython("import sys; sys.path.insert(0, '/core')\nfrom downtime.browser import ask\nask") as Door;
}
const door = load();
door.catch(() => undefined); // reported with the first question

const send = (reply: Reply) => (self as DedicatedWorkerGlobalScope).postMessage(reply);
self.onmessage = async ({ data }: MessageEvent<Ask>) => {
  let ask: Door;
  try { ask = await door; } catch { return send({ id: data.id, crash: "The calculator could not be loaded. Check your internet connection. We try again by ourselves." }); }
  try { send({ id: data.id, reply: ask(data.action, data.question, data.text) }); } catch (e) {
    console.error(e);
    send({ id: data.id, crash: /memory/i.test(String(e)) ? "This file is too large for the memory of the browser. Use fewer columns or fewer lines." : "The calculation failed. Reload the page and choose the file again." });
  }
};
