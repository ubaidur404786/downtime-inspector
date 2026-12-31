import { useEffect, useRef, useState } from "react";
import { STATES, here, liveSeries, monitor, useFresh, when, type LiveWarning, type State } from "../../lib/monitor";
import type { Answer, Series } from "../../lib/source";
import { DAY, HOUR } from "../../lib/time";
import { count, money } from "../../lib/words";
import { Strip } from "../../parts/Strip";
import { Advice } from "../../parts/Advice";

const STATE_WORDS: Record<State, string> = { new: "New", checked: "Checked", planned: "Repair planned", solved: "Solved", "false alarm": "False alarm" };
const closed = (w: LiveWarning) => w.state === "solved" || w.state === "false alarm";
const title = (w: LiveWarning) => (w.kind === "silent" ? ("all" in w.answer && w.answer.all ? "Sends no readings" : `No readings of ${w.answer.sensors.join(", ")}`) : `${w.answer.sensors[0]} unusually ${(w.answer as Answer).direction}`);

export function Now({ detail, onOut }: { detail?: string; onOut: () => void }) {
  const { data, problem, reload } = useFresh(() => Promise.all([monitor.warnings(), monitor.machines()]), onOut);
  // Stay on the same warning when a new one arrives or this one is closed: the next click must not hit another one.
  const shown = useRef<number>(undefined);
  if (!data) return problem ? <p className="error" role="alert">{problem}</p> : <p className="busy">Loading the warnings…</p>;
  const [list, machines] = data, open = list.filter((w) => !closed(w)), one = list.find((w) => String(w.id) === detail) ?? list.find((w) => w.id === shown.current) ?? list[0];
  shown.current = one?.id;
  const watched = machines.filter((m) => m.condition === "watched").length;
  return <>
    {problem && <p className="error" role="alert">{problem} What you see here may be old.</p>}
    <section className="intro">
      <h1>{open.length ? `${count(open.length, "warning")} to look at` : machines.length ? "Nothing needs you now" : "No machine is connected yet"}</h1>
      <p className="lead">{machines.length ? `${watched} of ${count(machines.length, "machine")} ${watched === 1 ? "is" : "are"} watched now.` : "Add your first machine. It learns for some days what is normal, and then it is watched."}
        {watched < machines.length && <> <a href="#/monitor/machines">See why the others are not</a></>}</p>
      {!machines.length && <a className="button" href="#/monitor/machines">Add a machine</a>}
    </section>
    {one && <div className="split">
      <ul className="list" aria-label="All warnings">{list.map((w) => <li key={w.id}><a className={closed(w) ? "closed" : undefined} href={`#/monitor/warnings/${w.id}`} aria-current={w === one ? "true" : undefined}><strong>{w.machine_name}</strong><span>{title(w)}</span><span>{when(w.raised)}, {STATE_WORDS[w.state].toLowerCase()}</span></a></li>)}</ul>
      <One key={one.id} warning={one} alarms={machines.find((m) => m.id === one.machine)?.alarms} onSaved={reload} />
    </div>}
  </>;
}

function One({ warning: w, alarms, onSaved }: { warning: LiveWarning; alarms?: { warnings: number; false: number }; onSaved: () => void }) {
  const [state, setState] = useState(w.state), [note, setNote] = useState(w.note), [status, setStatus] = useState(""), [readings, setReadings] = useState<Series>();
  const from = Date.parse(w.raised), to = Math.max(from, Date.parse(w.until)), view = { from: Math.min(from, Date.parse(w.since)) - DAY, to: to + 2 * HOUR };
  const answer = w.kind === "unusual" ? (w.answer as Answer) : null, sensor = w.answer.sensors[0];
  useEffect(() => {
    let current = true;
    liveSeries(w.machine, sensor, view.from, view.to).then((s) => current && setReadings(s), () => current && setReadings({ time: [], low: [], high: [] }));
    return () => { current = false; };
  }, [w.id, w.until]);
  const save = async (next: State) => {
    setState(next);
    try { await monitor.judge(w.id, next, note); setStatus("Saved"); onSaved(); } catch (e) { setState(w.state); setStatus((e as Error).message); }
  };
  return (
    <article className="one">
      <header><h1>{w.machine_name}: {title(w)}</h1>
        <p className="lead">Warning on {when(w.raised)}. {w.goes_on ? "It is still unusual." : w.kind === "unusual" ? `Unusual until ${when(w.until)}.` : `Nothing for more than ${"minutes" in w.answer ? w.answer.minutes : 0} minutes.`}
          {closed(w) && w.goes_on && <strong> You closed this warning, but the readings are not back to normal.</strong>}</p></header>
      <Strip series={readings} view={{ from: here(view.from), to: here(view.to) }} usual={answer?.facts.usual} marks={[{ key: "0", from: here(from), to: here(to), false: w.state === "false alarm" }]} label={`${sensor} around the warning`} height={270} />
      {answer ? <p><strong>What happened:</strong> {answer.why}</p> : <p>Without readings we cannot warn you. Check the device, its power and the network.</p>}
      <section className="judge" aria-label="What did you find?">
        <h2>What did you find?</h2>
        <div className="chips">{STATES.map((s) => <button key={s} aria-pressed={s === state} onClick={() => save(s)}>{STATE_WORDS[s]}</button>)}</div>
        <label className="field">Note for later <input value={note} maxLength={1000} onChange={(e) => { setNote(e.target.value); setStatus(""); }} /></label>
        <p className="run"><button className="button plain" disabled={note === w.note} onClick={() => save(state)}>Save the note</button><span role="status">{status}</span></p>
      </section>
      {w.per_hour !== null && <p>Your number: each hour this machine stands still costs {money(w.per_hour, w.currency)}.</p>}
      {alarms && <p className="hint">This machine had {count(alarms.warnings, "warning")} in the last 30 days. You marked {alarms.false} as false {alarms.false === 1 ? "alarm" : "alarms"}. {w.unsent > 0 ? `${count(w.unsent, "message")} could not be sent yet, we try again.` : w.sent > 0 ? `${count(w.sent, "message")} sent.` : "No message was sent for this warning."}</p>}
      {answer && <Advice answer={answer} />}
    </article>
  );
}
