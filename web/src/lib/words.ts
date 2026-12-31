import type { CheckedStop, Model, Offer, Result, Row } from "./source";

export const number = (v: number) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-US") : String(+v.toPrecision(4)));
export const money = (v: number, currency: string) => `${v < 0 ? "-" : ""}${Math.abs(Math.round(v)).toLocaleString("en-US")} ${currency}`;
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
export const hours = (h: number) => (Math.abs(h) >= 48 ? count(Math.round(h / 24), "day") : count(+h.toFixed(1), "hour"));

/** "10 hours before", "2 hours after the start". Late warnings are never dressed up. */
export function timing(stop: CheckedStop) {
  const h = stop.hours_before;
  return h === null ? "Not noticed" : h > 0 ? `${hours(h)} before` : h < 0 ? `${hours(-h)} after it began` : "At the same time";
}
export const level = (stop: CheckedStop, needed: number) => (stop.hours_before === null ? "missed" : stop.hours_before >= needed ? "early" : "late");
export const LEVELS = { early: "Early enough to plan", late: "Noticed, but too late to plan", missed: "Missed" };

export const offerFor = (result: Result, accept: number) => result.offers.reduce((best, o) => (Math.abs(o.accept - accept) < Math.abs(best.accept - accept) ? o : best));
export const rowFor = (result: Result, offer: Offer): Row | null => result.rows.find((r) => r.strictness === offer.strictness) ?? null;

export const MODEL_NAMES: Record<Model, string> = { xgboost: "XGBoost", tuned: "Our fine-tuned Qwen", original: "Original Qwen" };
export const MODEL_WORDS: Record<Model, string> = {
  xgboost: "Many small decision trees. It decides, but writes no text.",
  tuned: "A language model with 1.7 billion numbers, trained by us on sensor signals.",
  original: "The same language model before our training.",
};
/** The names of the dataset, in words for people who do not know them. */
export const TYPES: Record<string, string> = {
  "Point Anomaly": "One reading is wrong", "Sudden Spike Anomaly": "Sudden jump", "Sudden Flatline Anomaly": "The value stands still",
  "Change Point Anomaly": "New level", "Drift Anomaly": "Slow change", "Sparse Anomaly": "A few rare readings", "Normal Sequence": "Nothing unusual",
  "Nonlinear Pattern Anomaly": "Unusual shape", "Continuous Segment Anomaly": "A whole stretch is unusual", "Repeated Value Anomaly": "The same value again and again",
  "Amplitude Anomaly": "Swings too strongly", "Pattern Change Anomaly": "New pattern", "Periodic Change Anomaly": "New rhythm",
  "Trend Change Anomaly": "New direction", "Distributional Change Anomaly": "Different mix of values",
};

export type Choices = Record<string, Model>;
const KEY = "downtime-choices";
export const readChoices = (): Choices => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } };
export const saveChoices = (c: Choices) => { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* private window: it only lasts until the page closes */ } };
export function tally(choices: Choices) {
  const total = Object.values(choices).length, by = (m: Model) => Object.values(choices).filter((c) => c === m).length;
  return { total, xgboost: by("xgboost"), tuned: by("tuned"), original: by("original") };
}
