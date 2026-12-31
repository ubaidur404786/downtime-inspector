import type { ReactNode } from "react";
import type { Work } from "../App";
import type { Warning } from "../lib/source";
import { DAY, moment, parse, write } from "../lib/time";
import { hours, offerFor, rowFor, type Choices } from "../lib/words";
import { Strip } from "../parts/Strip";
import { useSeries } from "../parts/use";
import { Compare } from "./Compare";

interface Props { work: Work | null; accept: number; detail?: string; missing: ReactNode; choices: Choices; choose: (c: Choices) => void }

export function Warnings({ work, accept, detail, missing, choices, choose }: Props) {
  const comparing = detail === "compare", row = work && rowFor(work.result, offerFor(work.result, accept)), list = row?.warnings ?? [];
  const at = Math.min(list.length - 1, Math.max(0, Number(detail) || 0));
  return (
    <div className="page">
      <nav className="tabs" aria-label="Views"><a href="#/warnings" aria-current={!comparing ? "page" : undefined}>Warnings in your file</a><a href="#/warnings/compare" aria-current={comparing ? "page" : undefined}>Compare 3 answers</a></nav>
      {comparing ? <Compare choices={choices} choose={choose} /> : !work ? missing : !list.length ? <section className="empty"><h1>No warnings with this setting</h1><p>Accept more false alarms on the result page to see weaker signs.</p><a className="button" href="#/result">Back to the result</a></section>
        : <div className="split">
          <ul className="list" aria-label="All warnings">{list.map((w, i) => <li key={w.raised}><a href={`#/warnings/${i}`} aria-current={i === at ? "true" : undefined}><strong>{moment(parse(w.raised))}</strong><span>{w.false ? "No stop followed" : "Before or during a stop"}</span></a></li>)}</ul>
          <One key={`${work.round}-${at}-${accept}`} work={work} warning={list[at]} />
        </div>}
    </div>
  );
}

function One({ work, warning: w }: { work: Work; warning: Warning }) {
  const a = w.answer, from = parse(w.raised), to = parse(w.until);
  const stop = work.result.rows[0].stops.find((s) => parse(s.start) - 2 * DAY <= parse(w.raised) && parse(w.raised) <= parse(s.end));
  // Wide enough to see how it began and the stop that followed.
  const all = { from: parse(work.file.from), to: parse(work.file.to) };
  const view = { from: Math.max(all.from, from - DAY), to: Math.min(all.to, Math.max(to, stop ? parse(stop.end) : 0) + DAY / 2) };
  const readings = useSeries(work.file.id, a.sensors[0], write(view.from), write(view.to), work.round);
  const before = stop && (parse(stop.start) - parse(w.raised)) / 3600000;
  return (
    <article className="one">
      <header><h1>{a.sensors[0]} was unusually {a.direction}</h1>
        <p className="lead">Warning on {moment(parse(w.raised))}. {before === undefined ? "No stop followed within 48 hours, so we count it as a false alarm." : before > 0 ? `Your stop came ${hours(before)} later.` : `Your stop had begun ${hours(-before)} earlier.`}</p></header>
      <Strip series={readings} view={view} usual={a.facts.usual} marks={[{ key: "0", from, to, false: w.false }]} label={`${a.sensors[0]} around the warning`} stops={work.result.rows[0].stops.map((s) => ({ from: parse(s.start), to: parse(s.end) })).filter((s) => s.to > view.from && s.from < view.to)} height={270} />
      <p><strong>What you would have read then:</strong> {a.why}</p>
      <p className="hint">The yellow or striped area is the time the warning stayed open, until {moment(to)}.{w.stretches > 1 && ` ${w.stretches} unusual stretches with less than a day between them count as one warning.`}</p>
      <div className="columns">
        <section><h2>Check this first</h2>
          <ol className="steps">{a.steps.map((s) => <li key={s.do}>{s.do} {s.source ? <a href={s.source.url} target="_blank" rel="noreferrer">{s.source.title}</a> : <small>General advice</small>}</li>)}</ol>
          <p><strong>Who can help:</strong> {a.call}</p>
          {!!a.possible_causes.length && <p><strong>Possible cause, a guess:</strong> {a.possible_causes.join(", ")}</p>}</section>
        <section><h2>Why we warned</h2>
          <ul className="evidence">{a.evidence.map((e) => <li key={e.sensor} className={e.agrees ? "yes" : undefined}><strong>{e.sensor}</strong> {e.text}</li>)}</ul></section>
      </div>
      <p className="hint">Not sure if the machine should decide? <a href="#/warnings/compare">See how three models answer the same signal</a>.</p>
    </article>
  );
}
