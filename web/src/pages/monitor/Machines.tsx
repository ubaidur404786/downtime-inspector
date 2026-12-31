import { useEffect, useState, type FormEvent } from "react";
import { ago, here, liveSeries, monitor, useFresh, when, type Condition, type Machine, type MachineForm } from "../../lib/monitor";
import type { Pack, Series } from "../../lib/source";
import { DAY } from "../../lib/time";
import { count, number } from "../../lib/words";
import { Strip } from "../../parts/Strip";

const WORDS: Record<Condition, string> = { waiting: "Waiting for the first reading", learning: "Learning what is normal", watched: "Watched", "partly silent": "Some sensors are silent", silent: "Silent" };
const LOOK: Record<Condition, string> = { waiting: "late", learning: "late", watched: "early", "partly silent": "missed", silent: "missed" };
const NEW: MachineForm = { name: "", pack: "general", options: null, strictness: 1, silent_minutes: 30, per_hour: null, currency: "EUR", learn_hours: 168 };

export function Machines({ detail, packs, onOut }: { detail?: string; packs: Pack[]; onOut: () => void }) {
  const { data, problem, reload } = useFresh(monitor.machines, onOut), [secret, setSecret] = useState<{ id: number; key: string } | null>(null);
  if (!data) return problem ? <p className="error" role="alert">{problem}</p> : <p className="busy">Loading the machines…</p>;
  const one = data.find((m) => String(m.id) === detail), adding = detail === "new" || !data.length;
  return <>
    {problem && <p className="error" role="alert">{problem} What you see here may be old.</p>}
    {adding ? <section className="intro"><h1>Add a machine</h1><Settings packs={packs} start={NEW} save={async (f) => { const made = await monitor.add(f); setSecret(made); await reload(); location.hash = `#/monitor/machines/${made.id}`; }} /></section>
      : one ? <One key={one.id} machine={one} packs={packs} secret={secret?.id === one.id ? secret.key : ""} setKey={(key) => setSecret({ id: one.id, key })} reload={reload} />
        : <><section className="intro"><h1>Your machines</h1></section>
          <ul className="machines">{data.map((m) => <li key={m.id}><a href={`#/monitor/machines/${m.id}`}>{m.name}</a><span className={`badge ${LOOK[m.condition]}`}>{WORDS[m.condition]}</span>
            <span>{m.last ? `Last reading ${ago(m.last)}` : "No reading yet"}</span><span>{count(m.open, "open warning")}</span><span>In 30 days {count(m.alarms.warnings, "unusual reading")}, {m.alarms.false} marked as false</span></li>)}</ul>
          <a className="button" style={{ justifySelf: "start" }} href="#/monitor/machines/new">Add a machine</a></>}
  </>;
}

function One({ machine: m, packs, secret, setKey, reload }: { machine: Machine; packs: Pack[]; secret: string; setKey: (key: string) => void; reload: () => void }) {
  const [sensor, setSensor] = useState(""), [days, setDays] = useState(1), [readings, setReadings] = useState<Series>(), [problem, setProblem] = useState("");
  const shown = m.sensors.some((s) => s.name === sensor) ? sensor : m.sensors[0]?.name, end = m.last ? Date.parse(m.last) : 0, view = { from: end - days * DAY, to: end + 1 };
  useEffect(() => {
    let current = true;
    if (shown) liveSeries(m.id, shown, view.from, view.to).then((s) => current && setReadings(s), () => undefined);
    return () => { current = false; };
  }, [shown, end, days]);
  const act = async (question: string, job: () => Promise<unknown>) => {
    if (!confirm(question)) return;
    try { setProblem(""); await job(); reload(); } catch (e) { setProblem((e as Error).message); }
  };
  return (
    <article className="one">
      <a href="#/monitor/machines">All machines</a>
      <header><h1>{m.name}</h1><p><span className={`badge ${LOOK[m.condition]}`}>{WORDS[m.condition]}</span></p></header>
      {m.condition === "learning" && m.learn_until && <p>We learn until the readings reach {when(m.learn_until)}. <strong>Until then you get no warnings about unusual readings.</strong> The machine should run normally in this time.</p>}
      {m.condition === "silent" && <p>Nothing arrives, so we cannot warn you. Check the device, its power and the network.</p>}
      {m.condition === "partly silent" && <p>No readings arrive of {m.silent.join(", ")}.</p>}
      {m.problem && <p className="error" role="alert">{m.problem}</p>}
      {(secret || m.condition === "waiting") && <Connect secret={secret} />}
      {shown && <>
        <div className="run"><label className="field inline">Show <select value={shown} onChange={(e) => { setReadings(undefined); setSensor(e.target.value); }}>{m.sensors.map((s) => <option key={s.name}>{s.name}</option>)}</select></label>
          <label className="field inline">for <select value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={1}>1 day</option><option value={7}>7 days</option><option value={30}>30 days</option></select></label></div>
        <Strip series={readings} view={{ from: here(view.from), to: here(view.to) }} label={`${shown} of ${m.name}`} height={250} />
        <div className="scroll"><table><thead><tr><th>Sensor</th><th>Last value</th><th>Arrived</th><th>Checked</th></tr></thead><tbody>{m.sensors.map((s) => <tr key={s.name}><td>{s.name}</td><td>{s.value === null ? "" : number(s.value)}</td><td>{ago(s.seen)}</td>
          <td>{!m.watched.length ? "Not yet, first we learn" : m.watched.includes(s.name) || m.options ? "Yes" : "No, it was not there while we learned"}</td></tr>)}</tbody></table></div>
      </>}
      <details><summary>Change the settings</summary><Settings packs={packs} start={m} sensors={m.sensors.map((s) => s.name)} save={async (f) => { await monitor.change(m.id, f); reload(); }} /></details>
      <section className="judge"><h2>More</h2>
        {problem && <p className="error" role="alert">{problem}</p>}
        <p className="run"><button className="button plain" onClick={() => act(`Learn again from now? For ${number(m.learn_hours)} hours you get no warnings about unusual readings.`, () => monitor.learn(m.id))}>Learn again from now</button><small>After a repair or a new setting of the machine</small></p>
        <p className="run"><button className="button plain" onClick={() => act("Make a new key? The device must get the new key, the old one stops working at once.", async () => setKey((await monitor.key(m.id)).key))}>Make a new device key</button><small>When the key was lost or somebody else saw it</small></p>
        <p className="run"><button className="button plain" onClick={() => act(`Delete ${m.name} with all its readings and warnings? This cannot be undone.`, async () => { await monitor.remove(m.id); location.hash = "#/monitor/machines"; })}>Delete this machine</button><small>All its readings and warnings are deleted too</small></p>
      </section>
    </article>
  );
}

function Connect({ secret }: { secret: string }) {
  const [copied, setCopied] = useState(false), key = secret || "YOUR DEVICE KEY";
  return (
    <section className="connect"><h2>Connect the machine</h2>
      {secret ? <><p><strong>Copy this device key now. It is shown only once.</strong></p>
        <p className="run"><code>{secret}</code><button className="button" onClick={() => navigator.clipboard.writeText(secret).then(() => setCopied(true), () => undefined)}>{copied ? "Copied" : "Copy the key"}</button></p></>
        : <p>The device needs its key. If you do not have it any more, make a new one below.</p>}
      <p>Every device that can send a web request can be connected. It sends:</p>
      <pre>{`POST ${location.origin}/api/readings\nX-Device-Key: ${key}\nContent-Type: application/json\n\n{"readings": [{"time": "${new Date().toISOString().slice(0, 19)}Z", "values": {"vibration": 1.2, "temperature": 48}}]}`}</pre>
      <p className="hint">Without a time we use the moment of arrival. Old readings can be sent too, so the learning can start with your history.</p>
    </section>
  );
}

function Settings({ packs, start, sensors, save }: { packs: Pack[]; start: MachineForm; sensors?: string[]; save: (f: MachineForm) => Promise<void> }) {
  const [f, setF] = useState<MachineForm>(() => ({ name: start.name, pack: start.pack, options: start.options, strictness: start.strictness, silent_minutes: start.silent_minutes, per_hour: start.per_hour, currency: start.currency, learn_hours: start.learn_hours }));
  const [status, setStatus] = useState(""), [problem, setProblem] = useState(""), needs = !!packs.find((p) => p.name === f.pack)?.needs.column;
  const set = (change: Partial<MachineForm>) => { setF({ ...f, ...change }); setStatus(""); };
  const send = async (e: FormEvent) => {
    e.preventDefault(); setProblem("");
    try { await save({ ...f, options: needs && f.options?.column ? f.options : null }); setStatus("Saved"); } catch (x) { setProblem((x as Error).message); }
  };
  return (
    <form className="form wide" onSubmit={send}>
      <label className="field">Name of the machine <input value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} required /></label>
      <label className="field">Kind of machine <select value={f.pack} onChange={(e) => set({ pack: e.target.value })}>{packs.map((p) => <option key={p.name} value={p.name}>{p.title}</option>)}</select></label>
      {needs && <><label className="field">Sensor that shows when the compressor works <input value={f.options?.column ?? ""} list="sensors" maxLength={60} required onChange={(e) => set({ options: { column: e.target.value, runs_when: f.options?.runs_when ?? "high" } })} /><datalist id="sensors">{sensors?.map((s) => <option key={s} value={s} />)}</datalist></label>
        <label className="field">It works when the value is <select value={f.options?.runs_when ?? "high"} onChange={(e) => set({ options: { column: f.options?.column ?? "", runs_when: e.target.value as "high" | "low" } })}><option value="high">high</option><option value="low">low</option></select></label></>}
      <label className="field">Hours to learn what is normal <input type="number" min={1} max={1440} step="any" value={f.learn_hours} onChange={(e) => set({ learn_hours: e.target.valueAsNumber })} required /><small>A week (168) shows working days and weekends. For the compressor at least 24.</small></label>
      <label className="field">Strictness <input type="number" min={0.5} max={10} step="any" value={f.strictness} onChange={(e) => set({ strictness: e.target.valueAsNumber })} required /><small>1 is normal. Higher: fewer false alarms, but more is missed. Take the one marked “used” in the result of your Downtime Check.</small></label>
      <label className="field">Tell me after this many silent minutes <input type="number" min={2} max={10080} value={f.silent_minutes} onChange={(e) => set({ silent_minutes: e.target.valueAsNumber })} required /></label>
      <label className="field">Loss for each hour it stands still, if you know it <span className="run"><input type="number" min={0} step="any" value={f.per_hour ?? ""} onChange={(e) => set({ per_hour: e.target.value === "" ? null : e.target.valueAsNumber })} /><input aria-label="Currency" size={4} maxLength={8} value={f.currency} onChange={(e) => set({ currency: e.target.value })} required /></span></label>
      {problem && <p className="error" role="alert">{problem}</p>}
      <p className="run"><button className="button">Save</button><span role="status">{status}</span></p>
    </form>
  );
}
