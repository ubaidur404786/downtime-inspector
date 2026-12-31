import type { Answer } from "../lib/source";

/** What to do and why we warned. The same for old files and for connected machines. */
export function Advice({ answer: a }: { answer: Answer }) {
  return (
    <div className="columns">
      <section><h2>Check this first</h2>
        <ol className="steps">{a.steps.map((s) => <li key={s.do}>{s.do} {s.source ? <a href={s.source.url} target="_blank" rel="noreferrer">{s.source.title}</a> : <small>General advice</small>}</li>)}</ol>
        <p><strong>Who can help:</strong> {a.call}</p>
        {!!a.possible_causes.length && <p><strong>Possible cause, a guess:</strong> {a.possible_causes.join(", ")}</p>}</section>
      <section><h2>Why we warned</h2>
        <ul className="evidence">{a.evidence.map((e) => <li key={e.sensor} className={e.agrees ? "yes" : undefined}><strong>{e.sensor}</strong> {e.text}</li>)}</ul></section>
    </div>
  );
}
