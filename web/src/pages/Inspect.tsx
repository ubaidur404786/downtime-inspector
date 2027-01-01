/** The start: a file, its chart, one button, an answer in three columns. */
import { useEffect, useRef, useState } from "react";
import type { Found } from "../App";
import { compareKnown, type Sample } from "../lib/samples";
import { INSIDE, inspect, type Finding, type OpenFile, type Series } from "../lib/source";
import { clock, date, exact, moment, parse, type View } from "../lib/time";
import { count } from "../lib/words";
import { Drop, FileLook, type Open } from "../parts/Drop";
import { Assistant, Download, Share } from "../parts/Icons";
import { Strip } from "../parts/Strip";
import { useSeries } from "../parts/use";

interface Props { ready: boolean; file: OpenFile | null; name: string; sample?: Sample; busy: string; step: number; problem: string; open: Open; found: Found | null; setFound: (f: Found) => void }
const STEPS = ["Load the calculator", "Read the file", "Find the dates and the sensors"];

export function Inspect({ ready, file, name, sample, busy, step, problem, open, found, setFound }: Props) {
  if (busy) return (
    <div className="page talk"><p className="you">{busy}</p>
      <section className="says" role="status"><span className="face"><Assistant /></span>
        <ol className="progress">{STEPS.slice(INSIDE ? 0 : 1).map((words, i) => { const at = INSIDE ? i : i + 1; return <li key={words} className={at < step ? "done" : at === step ? "busy" : ""}>{words}{at === 0 && step === 0 && <small> The first time this can take up to a minute</small>}</li>; })}</ol>
      </section></div>);
  if (!file) return (
    <div className="page start">
      <h1>What happened in your machine data?</h1>
      <p className="lead">Add a file. You see the chart, and one click shows what is unusual.</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <Drop open={open} busy={false} />
      <section className="look-part"><h2>How your file should look</h2><FileLook /><p className="hint">No file yet? Take a real example from the list.{!ready && INSIDE && " The calculator is still loading, you can already choose a file."}</p></section>
    </div>);
  return <Talk key={file.id} {...{ file, name, sample, found, setFound }} />;
}

function Talk({ file, name, sample, found, setFound }: { file: OpenFile; name: string; sample?: Sample; found: Found | null; setFound: (f: Found) => void }) {
  const counted = !file.dated, unit = counted ? 1000 : 1;
  const whole = { from: parse(file.from) / unit, to: parse(file.to) / unit };
  const [view, setView] = useState<View>(whole), [all, setAll] = useState(false), [chosen, setChosen] = useState<number | null>(null);
  const [working, setWorking] = useState(false), [problem, setProblem] = useState(""), [told, setTold] = useState("");
  const charts = useRef<HTMLElement>(null), answer = useRef<HTMLElement>(null);
  // On and off draws a solid block, so these come last.
  const sorted = [...file.columns].sort((a, b) => +file.switches.includes(a) - +file.switches.includes(b));
  const columns = all ? sorted : sorted.slice(0, 4), zoomed = view.from > whole.from || view.to < whole.to;
  const around = (f: Finding): View => {
    const a = parse(f.since) / unit, b = parse(f.until) / unit, room = Math.max((b - a) * 2, (whole.to - whole.from) / 60);
    return { from: Math.max(whole.from, a - room), to: Math.min(whole.to, b + room) };
  };
  const zoom = (by: number) => setView((v) => {
    const middle = (v.from + v.to) / 2, half = Math.max(((v.to - v.from) / 2) * by, ((whole.to - whole.from) / file.rows) * 5);
    return { from: Math.max(whole.from, middle - half), to: Math.min(whole.to, middle + half) };
  });
  const move = (by: number) => setView((v) => { const size = v.to - v.from, from = Math.min(Math.max(whole.from, v.from + size * by), whole.to - size); return { from, to: from + size }; });
  const run = async () => {
    setWorking(true); setProblem("");
    try { setFound(await inspect(file.id)); } catch (e) { setProblem((e as Error).message); } finally { setWorking(false); }
  };
  // With one chart, chart and answer fit on one screen. With more, the answer comes first.
  useEffect(() => { if (found) (columns.length === 1 ? charts : answer).current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [found]);
  const show = (i: number) => {
    setChosen(i); setView(around(found!.findings[i]));
    if (!columns.includes(found!.findings[i].sensor)) setAll(true);
    charts.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const makePdf = async (share: boolean) => {
    setTold("Making the PDF…");
    try {
      const { pdf } = await import("../lib/pdf"), blob = await pdf({ file, name, sample, found: found! });
      const title = `${name.replace(/\.\w+$/, "")} - Downtime Inspector.pdf`, paper = new File([blob], title, { type: "application/pdf" });
      if (share && navigator.canShare?.({ files: [paper] })) { await navigator.share({ files: [paper], title }); return setTold(""); }
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: title });
      link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      setTold(share ? "This browser cannot share files, so the PDF was saved. Attach it to an email or a chat." : "The PDF is in your downloads.");
    } catch (e) { setTold((e as Error).name === "AbortError" ? "" : "The PDF could not be made. Try again."); }
  };
  const known = sample && found ? compareKnown(sample.known, found.findings) : [];
  return (
    <div className="page talk">
      <p className="you">{name}</p>
      <section className="says" ref={charts}><span className="face"><Assistant /></span>
        <div>
          <h1>{counted ? count(file.rows, "reading") : <>{count(file.rows, "reading")} from {date(whole.from)} to {date(whole.to)}</>}</h1>
          {file.notes.map((n) => <p key={n} className="hint">{n}</p>)}
          <div className="tools" role="group" aria-label="Move in the chart">
            <button onClick={() => zoom(0.5)}>Zoom in</button><button onClick={() => zoom(2)} disabled={!zoomed}>Zoom out</button>
            <button onClick={() => move(-0.5)} disabled={view.from <= whole.from}>Earlier</button><button onClick={() => move(0.5)} disabled={view.to >= whole.to}>Later</button>
            {zoomed && <button onClick={() => { setView(whole); setChosen(null); }}>Whole file</button>}<span className="hint mouse">Or drag over the chart</span>
          </div>
          {columns.map((c) => <Chart key={c} file={file} sensor={c} {...{ view, whole, unit, counted }} tall={columns.length === 1} onZoom={setView} findings={found?.findings ?? []} chosen={chosen} choose={setChosen} />)}
          {file.columns.length > 4 && !all && <button className="link" onClick={() => setAll(true)}>Show all {file.columns.length} sensors</button>}
          {!found && <p className="go-row"><button className="button go inspect" disabled={working} onClick={run}><Assistant />{working ? "Inspecting…" : "Inspect"}</button></p>}
          {problem && <p className="error" role="alert">{problem}</p>}
        </div>
      </section>
      {found && <section className="says" ref={answer} aria-live="polite"><span className="face"><Assistant /></span>
        <div>
          <h2>{found.findings.length ? `${count(found.findings.length, "unusual place")} found` : found.sensors.length ? "Nothing unusual found" : "No column could be inspected"}</h2>
          <table className="answer"><thead><tr><th>Label</th><th>Type</th><th>Explanation</th></tr></thead>
            <tbody>
              {found.findings.map((f, i) => <tr key={f.since + f.sensor} className={chosen === i ? "chosen" : ""} onClick={() => show(i)}>
                <td><span className="badge missed">{f.label}</span></td><td><strong>{i + 1} {f.type}</strong></td>
                <td><button className="link" aria-label={`Show number ${i + 1} on the chart`}>{when(f, counted)}</button><br />{f.explanation}</td></tr>)}
              {found.normal_percent !== null && <tr className="rest"><td><span className="badge early">Normal</span></td><td><strong>{found.findings.length ? "All the rest" : "Usual"}</strong></td><td>{found.normal_percent}% of the readings are in their usual range.</td></tr>}
            </tbody></table>
          {found.notes.map((n) => <p key={n} className="hint">{n}</p>)}
          {known.length > 0 && <div className="known"><h3>Is this right? The source reports {count(known.length, "event")}, we found {known.filter((k) => k.found).length}</h3>
            <ul>{known.map((k) => <li key={k.from} className={k.found ? "ok" : "bad"}>{k.found ? "Found" : "Missed"}: <span>{k.what}, {date((parse(k.from) + parse(k.to)) / 2)}</span></li>)}</ul>
            <p className="hint">Source: <a href={sample!.url} target="_blank" rel="noreferrer">{sample!.source}</a>{sample!.file === "compressor" && <>. For compressors there is a better method on the page <a href="#/check">Past stops</a></>}</p></div>}
          <div className="run"><button className="button" onClick={() => makePdf(false)}><Download />Save PDF</button><button className="button plain" onClick={() => makePdf(true)}><Share />Share PDF</button><span role="status" className="hint">{told}</span></div>
          <details><summary>How was this found?</summary><p>{found.how} This is a fixed calculation, no language model decides here. It looks back and explains the past. It does not know the reason.</p>
            {file.dated && <p>Would a warning have come early enough? <a href="#/check">Compare with your past stops</a></p>}</details>
        </div>
      </section>}
    </div>
  );
}

export const when = (f: Finding, counted: boolean) => {
  const a = parse(f.since), b = parse(f.until);
  if (counted) return a === b ? `Reading ${a / 1000 + 1}` : `Readings ${a / 1000 + 1} to ${b / 1000 + 1}`;
  return `${date(a)}, ${clock(a)}${a === b ? "" : ` to ${date(a) === date(b) ? clock(b) : moment(b)}`}`;
};

function Chart({ file, sensor, view, whole, unit, counted, tall, onZoom, findings, chosen, choose }: { file: OpenFile; sensor: string; view: View; whole: View; unit: number; counted: boolean; tall: boolean; onZoom: (v: View) => void; findings: Finding[]; chosen: number | null; choose: (i: number) => void }) {
  const zoomed = view.from > whole.from || view.to < whole.to;
  const got = useSeries(file.id, sensor, zoomed ? exact(view.from * unit) : undefined, zoomed ? exact(view.to * unit + 999) : undefined);
  // The old line stays until the finer one is there, so zooming does not flicker.
  const last = useRef<Series>(undefined);
  if (got) last.current = unit === 1 ? got : { ...got, time: got.time.map((t) => t / unit) };
  return (
    <div><p className="chart-name">{sensor}</p>
      <Strip series={last.current} view={view} height={tall ? 300 : 170} counted={counted} label={`Readings of ${sensor}`} onZoom={onZoom} onMark={(k) => choose(+k)}
        marks={findings.flatMap((f, i) => (f.sensors.includes(sensor) ? [{ key: String(i), from: parse(f.since) / unit, to: parse(f.until) / unit, label: `${i + 1} ${f.type}`, tag: f.sensor === sensor ? `${i + 1} ${f.type}` : `${i + 1}`, chosen: chosen === i }] : []))} />
    </div>
  );
}
