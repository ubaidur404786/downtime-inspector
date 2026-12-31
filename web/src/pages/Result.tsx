import type { Work } from "../App";

import { count, offerFor, rowFor } from "../lib/words";
import { History, Stops, Value } from "../parts/Found";

export function ResultPage({ work, accept, setAccept }: { work: Work; accept: number; setAccept: (a: number) => void }) {
  const { result, form } = work, offer = offerFor(result, accept), row = rowFor(result, offer), at = result.offers.indexOf(offer);
  const [first, ...rest] = offer.verdict.split(/(?<=\.) (?=[A-Z])/);
  return (
    <div className="page">
      <section className="verdict" aria-live="polite"><h1>{first}</h1>{rest.map((s) => <p key={s}>{s}</p>)}{form.note && <p className="note">{form.note}</p>}</section>
      <section className="board">
        <div className="slider">
          <label htmlFor="accept">How many false alarms do you accept? <strong>{offer.accept === 0 ? "None" : `At most ${count(offer.accept, "per month", "per month")}`}</strong></label>
          <input id="accept" className="range" type="range" min={0} max={result.offers.length - 1} step={1} value={at} aria-valuetext={`${offer.accept} per month`} onChange={(e) => setAccept(result.offers[+e.target.value].accept)} />
          <div className="ends"><span>None, but we miss more</span><span>Many, but we miss less</span></div>
        </div>
        <History work={work} row={row} />
      </section>
      {row && <div className="columns">
        <section><h2>Your stops</h2><Stops row={row} needed={result.hours_needed} /></section>
        <section><h2>What it is worth</h2><Value work={work} row={row} /></section>
      </div>}
      {row && !!row.warnings.length && <p><a className="button" href="#/warnings">Look at {count(row.warnings.length, "warning")}</a> <a className="button plain" href="#/report">Open the report</a></p>}
      <section className="fine">
        <h2>How far you can trust this</h2>
        <ul>
          <li>{result.method.how} We watched {result.watched_days} days, from {result.checked_from.slice(0, 10)}.</li>
          {result.notes.map((n) => <li key={n}>{n}</li>)}
          <li>{offer.simple ? `A simple limit alarm would have noticed ${offer.simple.noticed} of ${count(result.stops, "stop")}, with ${offer.simple.false_per_month} false alarms per month.` : "A simple limit alarm would have raised more false alarms than you accept."}</li>
        </ul>
        <details><summary>All settings we tried</summary>
          <div className="scroll"><table><thead><tr><th>Strictness</th><th>Noticed</th><th>Early enough</th><th>False alarms</th><th>Per month</th><th>Time under false alarm</th><th>Luck would do as well</th></tr></thead>
            <tbody>{result.rows.map((r) => <tr key={r.strictness} className={r === row ? "used" : undefined}><td>{r.strictness}{r === row && " (used)"}</td><td>{r.noticed} of {r.stops.length}</td><td>{r.in_time}</td><td>{r.false_alarms}</td><td>{r.false_per_month}</td><td>{(r.time_under_false_warning * 100).toFixed(1)}%</td><td>{r.luck === null ? "" : `${Math.round(r.luck * 100)}%`}</td></tr>)}</tbody></table></div>
        </details>
      </section>
    </div>
  );
}
