/** Everything the monitor pages ask the server. */
import { useCallback, useEffect, useState } from "react";
import { LoggedOut, ask, post } from "./server";
import type { Answer, Series } from "./source";
import { moment } from "./time";

export type Condition = "waiting" | "learning" | "watched" | "partly silent" | "silent";
export interface MachineForm {
  name: string; pack: string; options: { column: string; runs_when: "high" | "low" } | null; strictness: number; silent_minutes: number;
  per_hour: number | null; currency: string; learn_hours: number;
}
export interface Machine extends MachineForm {
  id: number; problem: string; condition: Condition; silent: string[]; watched: string[]; learn_from: string | null; learn_until: string | null; last: string | null;
  sensors: { name: string; seen: string; value: number | null }[]; alarms: { warnings: number; false: number }; open: number;
}
export const STATES = ["new", "checked", "planned", "solved", "false alarm"] as const;
export type State = (typeof STATES)[number];
export interface LiveWarning {
  id: number; machine: number; machine_name: string; per_hour: number | null; currency: string; raised: string; since: string; until: string;
  state: State; note: string; sent: number; unsent: number; goes_on: boolean; kind: "unusual" | "silent"; answer: Answer | { sensors: string[]; all: boolean; minutes: number };
}
export interface Targets { emails: string[]; webhook: string }
export interface Messages extends Targets {
  mail_server: string | null;
  messages: { id: number; channel: "email" | "webhook"; target: string; title: string; created: string; sent: string | null; tries: number; given_up: number; error: string }[];
}
export interface Account { needs_setup: boolean; name: string | null }

export const monitor = {
  account: () => ask<Account>("/account"),
  enter: (how: "setup" | "login", name: string, password: string) => ask(`/account/${how}`, post({ name, password })),
  leave: () => ask("/account/logout", post({})),
  password: (old: string, next: string) => ask("/account/password", post({ old, new: next })),
  machines: () => ask<Machine[]>("/machines"),
  add: (m: MachineForm) => ask<{ id: number; key: string }>("/machines", post(m)),
  change: (id: number, m: MachineForm) => ask<Machine>(`/machines/${id}`, post(m, "PUT")),
  key: (id: number) => ask<{ id: number; key: string }>(`/machines/${id}/key`, post({})),
  learn: (id: number) => ask<Machine>(`/machines/${id}/learn`, post({})),
  remove: (id: number) => ask(`/machines/${id}`, { method: "DELETE" }),
  warnings: () => ask<LiveWarning[]>("/warnings"),
  judge: (id: number, state: State, note: string) => ask(`/warnings/${id}`, post({ state, note }, "PUT")),
  messages: () => ask<Messages>("/messages"),
  targets: (t: Targets) => ask<Messages>("/messages", post(t, "PUT")),
  test: () => ask<Messages>("/messages/test", post({})),
};

/** The server speaks UTC. The charts draw "times without a zone", so we move them to the clock of this computer. */
export const here = (utc: number) => utc - new Date(utc).getTimezoneOffset() * 60000;
export const when = (iso: string) => moment(here(Date.parse(iso)));
export function ago(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
export async function liveSeries(machine: number, sensor: string, from: number, to: number): Promise<Series> {
  const s = await ask<Series>(`/machines/${machine}/series?${new URLSearchParams({ sensor, start: new Date(from).toISOString(), end: new Date(to).toISOString() })}`);
  return { ...s, time: s.time.map(here) };
}

/** Asks again every 10 seconds. An old answer stays visible while the server is away, together with the problem. */
export function useFresh<T>(load: () => Promise<T>, onLoggedOut: () => void) {
  const [data, setData] = useState<T>(), [problem, setProblem] = useState("");
  const reload = useCallback(async () => {
    try { setData(await load()); setProblem(""); } catch (e) { if (e instanceof LoggedOut) onLoggedOut(); else setProblem((e as Error).message); }
  }, []);
  useEffect(() => { reload(); const timer = setInterval(reload, 10000); return () => clearInterval(timer); }, []);
  return { data, setData, problem, reload };
}
