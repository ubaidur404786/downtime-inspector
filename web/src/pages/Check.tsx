import { useRef, useState, type DragEvent } from "react";
import { EMPTY, type Form, type Work } from "../App";
import { EXAMPLE_PRICES, SAMPLES, type Sample } from "../lib/samples";
import { INSIDE, backtest, closeFile, openFile, type OpenFile, type Pack, type Prices } from "../lib/source";
import { date, parse, write } from "../lib/time";
import { count } from "../lib/words";
import { Strip } from "../parts/Strip";
import { useSeries } from "../parts/use";

const PRICE_WORDS: [keyof Prices, string][] = [
  ["per_hour", "Loss for each hour the machine stands still"], ["stop_hours", "Hours of a typical emergency stop"], ["planned_hours", "Production hours lost when the repair is planned"],
  ["emergency_repair", "Price of an emergency repair"], ["planned_repair", "Price of a planned repair"], ["check", "Price of one visit to check a warning"]];

interface Props { packs: Pack[]; file: OpenFile | null; form: Form; setFile: (f: OpenFile | null) => void; setForm: (f: Form) => void; onResult: (w: Omit<Work, "round">) => void }

export function Check({ packs, file, form, setFile, setForm, onResult }: Props) {
  const [busy, setBusy] = useState(""), [problem, setProblem] = useState(""), [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const work = async (what: string, job: () => Promise<void>) => {
    setBusy(what); setProblem("");
    try { await job(); } catch (e) { setProblem((e as Error).message); } finally { setBusy(""); }
  };
  const take = (name: string, read: () => Promise<string>, sample?: Sample) => work(`Reading ${name}`, async () => {
    const opened = await openFile(await read());
    if (file) closeFile(file.id);
    const from = parse(opened.from), to = parse(opened.to);
    setFile(opened);
    setForm(sample ? { ...EMPTY, name, note: sample.note, pack: sample.pack, column: sample.options?.column ?? "", runs_when: sample.options?.runs_when ?? "high", calm_until: sample.calm_until, stops: sample.stops, accept: sample.accept, hours_needed: sample.hours_needed, use_prices: true }
      : { ...EMPTY, name, calm_until: write(from + (to - from) * 0.3) });
  });
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f && !busy) take(f.name, () => f.text()); };
  return (
    <div className="page">
      <section className="intro">
        <h1>What would we have noticed in your machine's past?</h1>
        <p className="lead">Give us old readings and the dates of past stops. You see which stops we would have noticed, how early, and with how many false alarms. <a href="#/guide">See how it works, step by step</a></p>
      </section>
      <section className={`drop${over ? " over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop} aria-label="Choose a file">
        <div>
          <button className="button" disabled={!!busy} onClick={() => picker.current?.click()}>{file ? "Choose another file" : "Choose a CSV file"}</button>
          <input ref={picker} type="file" accept=".csv,.txt,.tsv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) take(f.name, () => f.text()); }} />
          <p className="hint">Or drop it here. One column with date and time, one column for each sensor, names in the first line.{INSIDE && " The file stays in your browser."}</p>
        </div>
        <div className="samples"><p>No file at hand? Try an example:</p>
          {SAMPLES.map((s) => <button key={s.file} className="sample" disabled={!!busy} onClick={() => take(s.title, async () => (await fetch(`./samples/${s.file}.csv`)).text(), s)}><strong>{s.title}</strong><span>{s.about}</span></button>)}
          <p>Or download example files to try it yourself: <a href="./samples/pump.csv" download>pump.csv</a>, <a href="./samples/compressor.csv" download>compressor.csv</a>. <a href="#/guide/files">What to enter</a></p>
        </div>
      </section>
      <div role="status" className="status">{busy && <p className="busy">{busy}…</p>}</div>
      {problem && <p className="error" role="alert">{problem}</p>}
      {file && <Details key={file.id} packs={packs} file={file} form={form} setForm={setForm} busy={!!busy} onRun={() => work("Playing your history with 10 settings", async () => {
        const pack = packs.find((p) => p.name === form.pack);
        const result = await backtest(file.id, {
          pack: form.pack, options: pack && "column" in pack.needs && form.column ? { column: form.column, runs_when: form.runs_when } : null, calm_until: form.calm_until,
          stops: form.stops, accept_per_month: form.accept, hours_needed: form.hours_needed, prices: form.use_prices ? form.prices : null });
        onResult({ file, form, result, example: JSON.stringify(form.prices) === JSON.stringify(EXAMPLE_PRICES) });
      })} />}
    </div>
  );
}

function Details({ packs, file, form, setForm, busy, onRun }: { packs: Pack[]; file: OpenFile; form: Form; setForm: (f: Form) => void; busy: boolean; onRun: () => void }) {
  const [sensor, setSensor] = useState(file.columns.find((c) => c !== form.column) ?? file.columns[0]);
  const readings = useSeries(file.id, sensor), view = { from: parse(file.from), to: parse(file.to) };
  const set = (part: Partial<Form>) => setForm({ ...form, ...part });
  const pack = packs.find((p) => p.name === form.pack), calm = parse(form.calm_until) || view.from;
  const setStop = (i: number, part: object) => set({ stops: form.stops.map((s, j) => (j === i ? { ...s, ...part } : s)) });
  const open = form.stops.some((s) => !s.start || !s.end);
  const why = !pack ? INSIDE ? "The calculator is still loading." : "Waiting for the server." : open ? "A stop has no start or no end yet." : pack && "column" in pack.needs && !form.column ? "Choose the column that shows when the compressor works." : "";
  return (
    <form className="details" onSubmit={(e) => { e.preventDefault(); if (!why) onRun(); }}>
      <section>
        <h2>{form.name}</h2>
        <p>{count(file.rows, "reading")} from {date(view.from)} to {date(view.to)}. {form.note}</p>
        {file.notes.map((n) => <p key={n} className="note">{n}</p>)}
      </section>
      <section>
        <h2>When was the machine healthy?</h2>
        <p>We learn what is normal from this time. It must not contain a stop, or the 48 hours before one.</p>
        {file.columns.length > 1 && <label className="field inline">Show <select value={sensor} onChange={(e) => setSensor(e.target.value)}>{file.columns.map((c) => <option key={c}>{c}</option>)}</select></label>}
        <Strip series={readings} view={view} calmUntil={calm} stops={form.stops.filter((s) => s.start && s.end).map((s) => ({ from: parse(s.start), to: parse(s.end) }))} label={`Readings of ${sensor}, the calm time and your stops`} height={230} />
        <input className="range" type="range" aria-label="End of the calm time" min={view.from} max={view.to} step={3600000} value={calm} aria-valuetext={date(calm)} onChange={(e) => set({ calm_until: write(+e.target.value) })} />
        <label className="field inline">Healthy from the beginning until <input type="datetime-local" required value={form.calm_until} min={write(view.from)} max={write(view.to)} onChange={(e) => set({ calm_until: e.target.value })} /></label>
      </section>
      <section>
        <h2>When did it stop?</h2>
        <p>Add each stop or failure after the calm time. Use the same clock as the file.</p>
        {form.stops.map((s, i) => (
          <div className="stop-row" key={i}>
            <label className="field">Start of stop {i + 1}<input type="datetime-local" value={s.start} min={write(view.from)} max={write(view.to)} onChange={(e) => setStop(i, { start: e.target.value })} /></label>
            <label className="field">End<input type="datetime-local" value={s.end} min={s.start} onChange={(e) => setStop(i, { end: e.target.value })} /></label>
            <button type="button" className="button plain" aria-label={`Remove stop ${i + 1}`} onClick={() => set({ stops: form.stops.filter((_, j) => j !== i) })}>Remove</button>
          </div>))}
        <button type="button" className="button plain" onClick={() => set({ stops: [...form.stops, { start: "", end: "" }] })}>Add a stop</button>
        {!form.stops.length && <p className="hint">Without a stop we can only count alarms.</p>}
      </section>
      <section>
        <h2>What kind of machine is it?</h2>
        <div className="kinds">{packs.map((p) => <label key={p.name} className="kind"><input type="radio" name="pack" checked={form.pack === p.name} onChange={() => set({ pack: p.name })} /><span><strong>{p.title}</strong><small>{p.about}</small></span></label>)}</div>
        {pack && "column" in pack.needs && <div className="stop-row">
          <label className="field">{pack.needs.column}<select value={form.column} onChange={(e) => set({ column: e.target.value })}><option value="">Choose a column</option>{file.columns.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="field">It works when this value is<select value={form.runs_when} onChange={(e) => set({ runs_when: e.target.value as "high" | "low" })}><option value="high">high</option><option value="low">low</option></select></label></div>}
        <label className="field narrow">Hours you need to turn an emergency into a planned repair<input type="number" min={0} max={48} step="any" required value={form.hours_needed} onChange={(e) => set({ hours_needed: +e.target.value })} /></label>
      </section>
      <section>
        <h2>What does a stop cost?</h2>
        <label className="tick-box"><input type="checkbox" checked={form.use_prices} onChange={(e) => set({ use_prices: e.target.checked })} /> Estimate the value in money</label>
        {form.use_prices && <><p className="hint">The numbers below are examples. Replace them with yours.</p>
          <div className="prices">{PRICE_WORDS.map(([key, words]) => <label className="field" key={key}>{words}<input type="number" min={0} step="any" required value={form.prices[key]} onChange={(e) => set({ prices: { ...form.prices, [key]: +e.target.value } })} /></label>)}
            <label className="field">Currency<input value={form.currency} maxLength={5} required onChange={(e) => set({ currency: e.target.value })} /></label></div></>}
      </section>
      <div className="run"><button className="button go" disabled={busy || !!why}>{busy ? "Checking your history…" : "Check my history"}</button>{why && <p className="hint">{why}</p>}</div>
    </form>
  );
}
