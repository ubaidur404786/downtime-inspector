import type { Inspection, OpenFile, Pack, Result, Series, Source } from "./source";

/** The server does not know this person any more. */
export class LoggedOut extends Error {}

export async function ask<T>(path: string, options?: RequestInit): Promise<T> {
  let reply: Response;
  try { reply = await fetch(`/api${path}`, options); } catch { throw new Error("The server does not answer. Start it and try again."); }
  const body = await reply.json().catch(() => null);
  if (reply.ok) return body as T;
  if (reply.status === 401 && !path.startsWith("/account")) throw new LoggedOut("Please log in.");
  if (typeof body?.detail === "string") throw new Error(body.detail);
  // FastAPI lists the wrong fields one by one.
  if (Array.isArray(body?.detail)) throw new Error(body.detail.map((d: { loc: string[]; msg: string }) => `${d.loc.at(-1)}: ${d.msg}`).join(". "));
  throw new Error("The server does not answer. Start it and try again.");
}
export const post = (body: unknown, method = "POST"): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const server: Source = {
  packs: () => ask<Pack[]>("/packs"),
  openFile: (text) => ask<OpenFile>("/files", post({ text })),
  closeFile: (id) => ask(`/files/${id}`, { method: "DELETE" }).catch(() => undefined),
  inspect: (id) => ask<Inspection>(`/files/${id}/inspect`),
  backtest: (id, question) => ask<Result>(`/files/${id}/backtest`, post(question)),
  series: (id, sensor, start, end) => ask<Series>(`/files/${id}/series?${new URLSearchParams({ sensor, ...(start && { start }), ...(end && { end }) })}`),
};
