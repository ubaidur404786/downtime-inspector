import type { Inspection, OpenFile, Pack, Result, Series, Source } from "./source";

/** Python runs in a worker, so the page stays usable while it calculates. */
let worker: Worker | null = null, number = 0;
const waiting = new Map<number, { done: (answer: never) => void; failed: (error: Error) => void }>();
export interface Ask { id: number; action: string; question: string; text: string }
export interface Reply { id: number; reply?: string; crash?: string }

function stop(message: string) {
  worker?.terminate();
  worker = null; // the next question starts a new one
  for (const { failed } of waiting.values()) failed(new Error(message));
  waiting.clear();
}
function start() {
  const made = new Worker(new URL("./python.worker.ts", import.meta.url), { type: "module" });
  made.onmessage = ({ data }: MessageEvent<Reply>) => {
    if (data.crash) return stop(data.crash);
    const { answer, problem } = JSON.parse(data.reply!), one = waiting.get(data.id);
    waiting.delete(data.id);
    if (problem) one?.failed(new Error(problem)); else one?.done(answer as never);
  };
  made.onerror = () => stop("The calculator could not start. Use a current version of Chrome, Edge, Firefox or Safari.");
  return made;
}
function ask<T>(action: string, question: object = {}, text = "") {
  worker ??= start();
  return new Promise<T>((done, failed) => {
    waiting.set(++number, { done, failed });
    worker!.postMessage({ id: number, action, question: JSON.stringify(question), text } satisfies Ask);
  });
}

export const browser: Source = {
  packs: () => ask<Pack[]>("packs"),
  openFile: async (text) => ({ ...(await ask<Omit<OpenFile, "id">>("open", {}, text)), id: String(number) }),
  closeFile: async () => undefined, // opening a new file already forgets the old one
  inspect: () => ask<Inspection>("inspect"),
  backtest: (_, question) => ask<Result>("backtest", question),
  series: (_, sensor, start, end) => ask<Series>("series", { sensor, start, end }),
};
