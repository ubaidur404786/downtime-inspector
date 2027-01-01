import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { MODELS, type Compared, type Result, type Row } from "../src/lib/source";
import { compareKnown } from "../src/lib/samples";
import { parse, ticks, write } from "../src/lib/time";
import { TYPES, level, offerFor, rowFor, tally, timing } from "../src/lib/words";
import { linePath, placeTags } from "../src/parts/Strip";

const stop = (hours_before: number | null) => ({ start: "2026-03-01T00:00", end: "2026-03-01T05:00", warned: null, hours_before });

test("a late warning is never called early", () => {
  expect([timing(stop(10)), timing(stop(-2)), timing(stop(null)), timing(stop(72))]).toEqual(["10 hours before", "2 hours after it began", "Not noticed", "3 days before"]);
  expect([10, 3, -2, null].map((h) => level(stop(h), 4))).toEqual(["early", "late", "late", "missed"]);
});

test("times keep the clock of the file", () => {
  expect(write(parse("2026-03-29T02:30"))).toBe("2026-03-29T02:30");
  expect(ticks({ from: parse("2026-03-01T00:00"), to: parse("2026-03-02T00:00") }, 450).map((t) => t.text)).toContain("12:00");
});

test("the slider finds the setting that the server chose", () => {
  const result = { offers: [{ accept: 0, strictness: null }, { accept: 2, strictness: 4 }, { accept: 5, strictness: 1 }], rows: [{ strictness: 1 }, { strictness: 4 }] as Row[] } as unknown as Result;
  expect(rowFor(result, offerFor(result, 2.4))).toEqual({ strictness: 4 });
  expect(rowFor(result, offerFor(result, 0))).toBeNull();
});

test("the pen lifts at a pause", () => {
  expect(linePath({ time: [0, 1, 2], low: [1, null, 1], high: [1, null, 1] }, (t) => t, (v) => v).match(/M/g)).toHaveLength(2);
});

test("saved answers are complete, and their types have plain words", () => {
  const data = JSON.parse(readFileSync(new URL("../public/compare.json", import.meta.url), "utf8")) as Compared;
  for (const signal of data.signals) for (const m of MODELS) {
    const a = signal.answers[m];
    expect(["Anomaly", "Normal", null]).toContain(a.label);
    if (a.type) expect(TYPES[a.type], a.type).toBeTruthy();
  }
  expect(data.accuracy.original).toBeUndefined(); // it was never measured, so no number may appear
  expect(tally({ a: "tuned", b: "tuned", c: "xgboost" })).toEqual({ total: 3, xgboost: 1, tuned: 2, original: 0 });
});

test("names on the strip never cover each other", () => {
  const tags = placeTags([{ key: "a", tag: "1 Sudden drop", at: 10 }, { key: "b", tag: "2 Short spike", at: 40 }, { key: "c", tag: "3 Slow rise", at: 41 }, { key: "d", tag: "4 Short drop", at: 395 }], 400);
  expect(tags.map((t) => t.text)).toEqual(["1", "2", "4 Short drop"]);
  expect(tags.at(-1)!.at).toBeLessThanOrEqual(400 - "4 Short drop".length * 7.4);
});

test("an example event counts as found only when the finding lies in it", () => {
  const known = [{ what: "Leak", from: "2020-04-18T00:00", to: "2020-04-18T23:59" }];
  expect(compareKnown(known, [{ since: "2020-04-17T09:00:00", until: "2020-04-18T00:18:00" }])[0].found).toBe(false);
  expect(compareKnown(known, [{ since: "2020-04-18T03:00:00", until: "2020-04-18T03:00:00" }])[0].found).toBe(true);
});
