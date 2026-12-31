import { useEffect, useState } from "react";
import { MODELS, compared, type Compared, type ModelAnswer } from "../lib/source";
import { MODEL_NAMES, MODEL_WORDS, TYPES, count, tally, type Choices } from "../lib/words";
import { Strip } from "../parts/Strip";

/** Saved answers on example signals. The user decides first; then the right answer is shown. */
export function Compare({ choices, choose }: { choices: Choices; choose: (c: Choices) => void }) {
  const [data, setData] = useState<Compared>(), [at, setAt] = useState(0), [problem, setProblem] = useState(false);
  useEffect(() => { compared().then(setData, () => setProblem(true)); }, []);
  if (problem) return <p className="error" role="alert">The saved answers could not be loaded. Reload the page.</p>;
  if (!data) return <p className="busy">Loading the saved answers…</p>;
  const signal = data.signals[at], chosen = choices[signal.id], told = tally(choices);
  const labels = new Set(MODELS.map((m) => signal.answers[m].label));
  const word = (l: string | null) => (l === "Anomaly" ? "Something is wrong" : l === "Normal" ? "All normal" : "No usable answer");
  return (
    <>
      <section className="intro"><h1>Three models, one signal. Whom do you trust?</h1>
        <p className="lead">Look at the readings, read the three answers, and choose one. Then you see what is right.</p>
        <p className="note">Saved answers on example signals, not on your file. Your choice does not change any warning.</p></section>
      <div className="chips" role="group" aria-label="Example signals">{data.signals.map((s, i) => <button key={s.id} aria-pressed={i === at} onClick={() => setAt(i)}>{choices[s.id] && <span aria-label="answered">✓ </span>}{s.name}</button>)}</div>
      <section className="board"><Strip counted series={{ time: signal.values.map((_, i) => i), low: signal.values, high: signal.values }} view={{ from: 0, to: signal.values.length - 1 }} label={`${signal.values.length} readings of the example signal`} height={220} /><p className="hint">{signal.source}, so we know the right answer. {signal.values.length} readings.</p></section>
      <p className="agree">{labels.size === 1 ? "All three say the same." : "The models disagree."}</p>
      <div className="three">{MODELS.map((m) => { const a: ModelAnswer = signal.answers[m], score = data.accuracy[m]; return (
        <section key={m} className={chosen === m ? "chosen" : undefined}>
          <h2>{MODEL_NAMES[m]}</h2><p className="hint">{MODEL_WORDS[m]}</p>
          <p className="says">{word(a.label)}</p>
          {a.type && a.label === "Anomaly" && <p><strong>{TYPES[a.type] ?? a.type}</strong> <small>{a.type}</small></p>}
          <p>{a.why ?? "No text from this model."}</p>
          {a.numbers_right !== null && <p className={a.numbers_right ? "ok" : "bad"}>{a.numbers_right ? "✓ Its numbers are in the readings" : "⚠ It names a number that is not in the readings"}</p>}
          <p className="score">{score ? `${Math.round(score * 100)}% balanced accuracy on ${data.tested_signals} unseen signals${m === "xgboost" ? ", the best of our test" : ""}` : "Not measured, only tried on these examples"}</p>
          <button className={`button${chosen === m ? "" : " plain"}`} aria-pressed={chosen === m} onClick={() => choose({ ...choices, [signal.id]: m })}>{chosen === m ? "You trust this one" : "I trust this one"}</button>
        </section>); })}</div>
      <section className="truth" aria-live="polite">{chosen ? <><h2>{signal.answers[chosen].label === signal.label ? "Good choice: " : "This model was wrong: "}{signal.label === "Anomaly" ? "something is wrong in this signal" : "this signal is normal"}</h2>
        <p>{MODELS.filter((m) => signal.answers[m].label === signal.label).map((m) => MODEL_NAMES[m]).join(" and ") || "No model"} gave the right answer.</p>
        {at < data.signals.length - 1 && <button className="button plain" onClick={() => { setAt(at + 1); window.scrollTo(0, 0); }}>Next signal</button>}</> : <p>The right answer appears after your choice.</p>}
        {told.total > 0 && <p className="hint">Your choices so far, saved only in this browser: {MODELS.map((m) => `${MODEL_NAMES[m]} ${told[m]}`).join(", ")}, from {count(told.total, "signal")}. <button className="link" onClick={() => choose({})}>Start again</button></p>}</section>
    </>
  );
}
