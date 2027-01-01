/** The only place that talks to the core: through our server, or inside this browser. */
import { browser } from "./browser";
import { server } from "./server";

export interface Pack { name: string; title: string; about: string; needs: Record<string, string> }
export interface OpenFile { id: string; columns: string[]; /** only on and off */ switches: string[]; rows: number; dated: boolean; notes: string[]; from: string; to: string }
export interface Series { time: number[]; low: (number | null)[]; high: (number | null)[] }
export interface Finding {
  label: "Anomaly" | "Normal"; type: string; explanation: string; sensor: string; sensors: string[]; since: string; until: string; strength: number;
  facts: { usual: number; peak: number; lasting: string; stretches: number };
}
export interface Inspection { findings: Finding[]; sensors: string[]; notes: string[]; normal_percent: number | null; how: string }
export interface Stop { start: string; end: string }
export interface Prices { per_hour: number; stop_hours: number; planned_hours: number; emergency_repair: number; planned_repair: number; check: number }
export interface Question {
  pack: string; options: { column: string; runs_when: "high" | "low" } | null; calm_until: string;
  stops: Stop[]; accept_per_month: number; hours_needed: number; prices: Prices | null;
}
export interface Step { do: string; source: { title: string; url: string } | null }
export interface Answer {
  since: string; until: string; sensors: string[]; direction: "high" | "low"; strength: number; why: string;
  facts: { usual: number; peak: number; now: number; change_percent: number | null; hours_lasting: number };
  evidence: { sensor: string; agrees: boolean; text: string }[]; possible_causes: string[]; call: string; steps: Step[];
}
export interface Warning { raised: string; since: string; until: string; stretches: number; false: boolean; /** what was known at the moment it was raised */ answer: Answer }
export interface CheckedStop extends Stop { warned: string | null; hours_before: number | null }
export interface Row {
  strictness: number; noticed: number; in_time: number; false_alarms: number; false_per_month: number; time_under_false_warning: number;
  luck: number | null; stops: CheckedStop[]; warnings: Warning[]; value: { avoided: number; formula: string } | null;
}
export interface Offer { accept: number; strictness: number | null; verdict: string; simple: Pick<Row, "noticed" | "in_time" | "false_alarms" | "false_per_month"> | null }
export interface Result {
  watched_days: number; checked_from: string; stops: number; stops_given: number; hours_needed: number;
  method: { name: string; how: string }; sensors: string[]; rows: Row[]; offers: Offer[]; notes: string[];
}

export interface Source {
  packs(): Promise<Pack[]>;
  openFile(text: string): Promise<OpenFile>;
  closeFile(id: string): Promise<unknown>;
  inspect(id: string): Promise<Inspection>;
  backtest(id: string, question: Question): Promise<Result>;
  series(id: string, sensor: string, start?: string, end?: string): Promise<Series>;
}
/** True in the online app: the core runs in this browser and the file never leaves the computer. */
export const INSIDE = import.meta.env.MODE === "pages";
export const { packs, openFile, closeFile, backtest, series, inspect }: Source = INSIDE ? browser : server;

export const MODELS = ["xgboost", "tuned", "original"] as const;
export type Model = (typeof MODELS)[number];
export interface ModelAnswer { label: "Anomaly" | "Normal" | null; type: string | null; why: string | null; numbers_right: boolean | null }
export interface Example { id: string; name: string; source: string; values: number[]; label: "Anomaly" | "Normal"; answers: Record<Model, ModelAnswer> }
export interface Compared { tested_signals: number; accuracy: Partial<Record<Model, number>>; signals: Example[] }
export const compared = async (): Promise<Compared> => (await fetch("./compare.json")).json();
