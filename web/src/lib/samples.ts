import type { Prices, Stop } from "./source";

/** Example prices. They are invented, and the app says so. */
export const EXAMPLE_PRICES: Prices = { per_hour: 2000, stop_hours: 6, planned_hours: 0, emergency_repair: 5000, planned_repair: 2000, check: 200 };
export interface Sample {
  file: string; title: string; about: string; note: string; pack: string; options: { column: string; runs_when: "high" | "low" } | null;
  calm_until: string; stops: Stop[]; accept: number; hours_needed: number;
}
export const SAMPLES: Sample[] = [
  { file: "pump", title: "Pump with worn bearings", about: "Invented readings. They show what a slow failure looks like.", note: "These readings are invented. The result is not a proof.",
    pack: "general", options: null, calm_until: "2026-02-09T00:00", stops: [{ start: "2026-03-10T14:00", end: "2026-03-10T23:00" }, { start: "2026-04-22T09:00", end: "2026-04-22T21:00" }], accept: 2, hours_needed: 24 },
  { file: "compressor", title: "Compressor of a train", about: "Real readings from 2020 with one reported air leak.", note: "Real readings: MetroPT-3 dataset, CC BY 4.0, one reading per minute.",
    pack: "compressed_air", options: { column: "idle", runs_when: "low" }, calm_until: "2020-03-01T00:00", stops: [{ start: "2020-04-18T00:00", end: "2020-04-18T23:59" }], accept: 3, hours_needed: 4 },
];
