/** The parts that the result page and the report share, so that they can never say different things. */
import { useState } from "react";
import type { Work } from "../App";
import type { Row } from "../lib/source";
import { moment, parse } from "../lib/time";
import { LEVELS, level, money, timing } from "../lib/words";
import { Strip, type Mark } from "./Strip";
import { useSeries } from "./use";

export function History({ work, row, fixed }: { work: Work; row: Row | null; fixed?: boolean }) {
  const { file, result } = work, [sensor, setSensor] = useState(result.sensors[0]);
  const readings = useSeries(file.id, sensor, undefined, undefined, work.round);
  const marks: Mark[] = (row?.warnings ?? []).map((w, i) => ({ key: String(i), from: parse(w.raised), to: parse(w.until), false: w.false, label: `${w.false ? "False alarm" : "Useful warning"}, ${moment(parse(w.raised))}` }));
  const stops = (row ?? result.rows[0]).stops.map((s) => ({ from: parse(s.start), to: parse(s.end) }));
  return <>
    {!fixed && result.sensors.length > 1 && <label className="field inline">Show <select value={sensor} onChange={(e) => setSensor(e.target.value)}>{result.sensors.map((s) => <option key={s}>{s}</option>)}</select></label>}
    <p className="chart-name">{sensor}</p>
    <Strip series={readings} view={{ from: parse(file.from), to: parse(file.to) }} calmUntil={parse(result.checked_from)} marks={marks} stops={stops} height={fixed ? 230 : 310}
      onMark={fixed ? undefined : (key) => { location.hash = `#/warnings/${key}`; }} label={`${sensor}: ${marks.filter((m) => !m.false).length} useful warnings, ${marks.filter((m) => m.false).length} false alarms, ${stops.length} stops`} />
    <ul className="legend"><li><i className="key-pen" />Readings</li><li><i className="key-marker" />Useful warning</li><li><i className="key-false" />False alarm</li><li><i className="key-stop" />Your stop</li></ul>
  </>;
}

export function Stops({ row, needed }: { row: Row; needed: number }) {
  if (!row.stops.length) return <p>No past stop was given, so we count every warning as a false alarm.</p>;
  return <ul className="stops">{row.stops.map((s) => { const l = level(s, needed); return (
    <li key={s.start}><span className={`badge ${l}`}>{timing(s)}</span><div><strong>Stop on {moment(parse(s.start))}</strong><small>{LEVELS[l]}{s.warned && `. Warning on ${moment(parse(s.warned))}`}</small></div></li>); })}</ul>;
}

export function Value({ work, row }: { work: Work; row: Row }) {
  if (!row.value) return <p>Add your prices on the first page to see an estimate.</p>;
  const loss = row.value.avoided < 0;
  return <><p className={`amount${loss ? " loss" : ""}`}>{money(row.value.avoided, work.form.currency)}</p>
    <p>{loss ? "The false alarms would have cost more than we saved." : row.value.avoided ? "Estimated loss avoided in the checked time." : "Nothing would have been saved."}{work.example && <strong> Example prices, not yours.</strong>}</p>
    <p className="hint">{row.value.formula}. Only stops that were noticed at least {work.result.hours_needed} hours before count.</p></>;
}
