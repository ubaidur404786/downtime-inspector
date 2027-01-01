import type { Prices, Stop } from "./source";

/** Example prices. They are invented, and the app says so. */
export const EXAMPLE_PRICES: Prices = { per_hour: 2000, stop_hours: 6, planned_hours: 0, emergency_repair: 5000, planned_repair: 2000, check: 200 };
/** What the makers of the data report. Only used to compare it with what we found, never to find it. */
export interface Known { what: string; from: string; to: string }
export interface Sample {
  file: string; title: string; about: string; source: string; url: string; known: Known[];
  /** filled in on the page "Past stops" */ past?: { pack: string; options: { column: string; runs_when: "high" | "low" } | null; calm_until: string; stops: Stop[]; accept: number; hours_needed: number; note: string };
}
const NAB = { source: "Numenta Anomaly Benchmark", url: "https://github.com/numenta/NAB" };
export const SAMPLES: Sample[] = [
  { file: "machine_temperature", title: "Machine temperature", about: "Large industrial machine", ...NAB,
    known: [{ what: "A marked place without a description", from: "2013-12-10T06:25", to: "2013-12-12T05:35" }, { what: "Planned shutdown", from: "2013-12-15T17:50", to: "2013-12-17T17:00" },
      { what: "First sign of the failure, hard to see", from: "2014-01-27T14:20", to: "2014-01-29T13:30" }, { what: "Failure of the machine", from: "2014-02-07T14:55", to: "2014-02-09T14:05" }],
    past: { pack: "general", options: null, calm_until: "2013-12-09T00:00", stops: [{ start: "2013-12-16T17:25", end: "2013-12-17T17:25" }, { start: "2014-02-08T14:30", end: "2014-02-09T14:30" }], accept: 2, hours_needed: 4,
      note: "Real readings. The source does not say when the stops ended, we assume one day later." } },
  { file: "server_cpu", title: "Server CPU", about: "Amazon data centre", ...NAB,
    known: [{ what: "First marked place", from: "2014-03-14T03:31", to: "2014-03-14T14:41" }, { what: "Second marked place", from: "2014-03-18T17:06", to: "2014-03-19T04:16" }, { what: "Failure of the server", from: "2014-03-20T21:26", to: "2014-03-21T03:41" }] },
  { file: "compressor", title: "Train compressor", about: "Four sensors, metro train", source: "MetroPT-3, CC BY 4.0", url: "https://archive.ics.uci.edu/dataset/791/metropt+3+dataset",
    known: [{ what: "Air leak", from: "2020-04-18T00:00", to: "2020-04-18T23:59" }],
    past: { pack: "compressed_air", options: { column: "idle", runs_when: "low" }, calm_until: "2020-03-01T00:00", stops: [{ start: "2020-04-18T00:00", end: "2020-04-18T23:59" }], accept: 3, hours_needed: 4,
      note: "Real readings: MetroPT-3 dataset, CC BY 4.0, one reading per minute." } },
  { file: "taxi_passengers", title: "Taxi passengers", about: "New York City", ...NAB,
    known: [{ what: "New York marathon", from: "2014-10-30T15:30", to: "2014-11-03T22:30" }, { what: "Thanksgiving", from: "2014-11-25T12:00", to: "2014-11-29T19:00" }, { what: "Christmas", from: "2014-12-23T11:30", to: "2014-12-27T18:30" },
      { what: "New Year", from: "2014-12-29T21:30", to: "2015-01-03T04:30" }, { what: "Snow storm", from: "2015-01-24T20:30", to: "2015-01-29T03:30" }] },
];
export const address = (s: Sample) => `./samples/${s.file}.csv`;

/** A reported event counts as found when the middle of a finding lies in it. Only touching its edge is not enough. */
export function compareKnown(known: Known[], findings: { since: string; until: string }[]) {
  const time = (t: string) => Date.parse(`${t}Z`);
  return known.map((k) => ({ ...k, found: findings.some((f) => { const m = (time(f.since) + time(f.until)) / 2; return m >= time(k.from) && m <= time(k.to); }) }));
}
