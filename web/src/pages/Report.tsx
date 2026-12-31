import { useState } from "react";
import type { Work } from "../App";
import { MODELS, type Pack } from "../lib/source";
import { date, moment, parse } from "../lib/time";
import { MODEL_NAMES, count, offerFor, rowFor, tally, type Choices } from "../lib/words";
import { History, Stops, Value } from "../parts/Found";

/** One page for the boss. It repeats the limits, because a report travels without the app. */
export function Report({ work, accept, choices, packs }: { work: Work; accept: number; choices: Choices; packs: Pack[] }) {
  const { result, form, file } = work, offer = offerFor(result, accept), row = rowFor(result, offer), told = tally(choices);
  const [machine, setMachine] = useState(form.name.replace(/\.(csv|txt|tsv)$/i, ""));
  return (
    <div className="page">
      <div className="report-bar"><label className="field">Name of the machine in the report<input value={machine} maxLength={80} onChange={(e) => setMachine(e.target.value)} /></label><button className="button go" onClick={() => print()}>Print or save as PDF</button></div>
      <article className="sheet">
        <header><h1>Downtime Check: {machine}</h1><p>{count(file.rows, "reading")}, {date(parse(file.from))} to {date(parse(file.to))}. {packs.find((p) => p.name === form.pack)?.title}. {form.note}</p></header>
        <p className="verdict-line">{offer.verdict}</p>
        <History work={work} row={row} fixed />
        {row && <div className="columns"><section><h2>Your stops</h2><Stops row={row} needed={result.hours_needed} /></section><section><h2>What it is worth</h2><Value work={work} row={row} /></section></div>}
        {row && !!row.warnings.length && <section><h2>Warnings you would have received</h2><div className="scroll"><table><thead><tr><th>When</th><th>What</th><th>Followed by a stop</th></tr></thead>
          <tbody>{row.warnings.slice(0, 15).map((w) => <tr key={w.raised}><td>{moment(parse(w.raised))}</td><td>{w.answer.why}</td><td>{w.false ? "No" : "Yes"}</td></tr>)}</tbody></table></div>
          {row.warnings.length > 15 && <p>And {row.warnings.length - 15} more in the app.</p>}</section>}
        <section><h2>How we checked, and the limits</h2><ul>
          <li>{result.method.how}</li><li>We watched {result.watched_days} days and accepted at most {offer.accept} false alarms per month.</li>
          {result.notes.map((n) => <li key={n}>{n}</li>)}<li>A warning belongs to a stop if it comes at most 48 hours before it, or during it.</li><li>This helps to plan repairs. It is not a safety system.</li></ul></section>
        {told.total > 0 && <section><h2>Whom you trusted</h2><p>In {count(told.total, "example signal")}, you chose {MODELS.map((m) => `${MODEL_NAMES[m]} ${told[m]}`).join(", ")}. This did not change the warnings above.</p></section>}
      </article>
    </div>
  );
}
