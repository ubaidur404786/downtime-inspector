import { Suspense, lazy, useEffect, useState } from "react";
import { EXAMPLE_PRICES, SAMPLES, address, type Sample } from "./lib/samples";
import type { Inspection, OpenFile, Pack, Prices, Result, Stop } from "./lib/source";
import { INSIDE, closeFile, openFile, packs as loadPacks } from "./lib/source";
import { parse, write } from "./lib/time";
import { readChoices, saveChoices, type Choices } from "./lib/words";
import { Check } from "./pages/Check";
import { Guide } from "./pages/Guide";
import { Inspect } from "./pages/Inspect";
import { Report } from "./pages/Report";
import { ResultPage } from "./pages/Result";
import { Warnings } from "./pages/Warnings";
import type { Open } from "./parts/Drop";
import { Download, Logo, Menu, Plus } from "./parts/Icons";

/** Everything the user typed. It stays while they move between the pages. */
export interface Form {
  name: string; note: string; pack: string; column: string; runs_when: "high" | "low"; calm_until: string;
  stops: Stop[]; accept: number; hours_needed: number; use_prices: boolean; prices: Prices; currency: string;
}
export const EMPTY: Form = { name: "", note: "", pack: "general", column: "", runs_when: "high", calm_until: "", stops: [], accept: 2, hours_needed: 4, use_prices: false, prices: EXAMPLE_PRICES, currency: "EUR" };
/** `example`: the prices were not changed, so every amount is marked as an example. */
export interface Work { file: OpenFile; form: Form; result: Result; example: boolean; round: number }

export type Found = Inspection;

/** The detailed check in four steps. It is a second page, because it asks for more than a file. */
const PAST = [["check", "Your past"], ["result", "Result"], ["warnings", "Warnings"], ["report", "Report"]] as const;
/** Not in the online version: a browser cannot watch a machine. */
const Monitor = import.meta.env.MODE === "pages" ? null : lazy(() => import("./pages/monitor/Monitor"));
const place = () => location.hash.replace(/^#\/?/, "").split("/");

export function App() {
  const [[page = "", detail, more], setPlace] = useState(place), [menu, setMenu] = useState(false);
  const [packs, setPacks] = useState<Pack[]>([]), [waiting, setWaiting] = useState(""), [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(""), [step, setStep] = useState(0);
  const [file, setFile] = useState<OpenFile | null>(null), [sample, setSample] = useState<Sample>(), [form, setForm] = useState(EMPTY), [found, setFound] = useState<Found | null>(null);
  const [work, setWork] = useState<Work | null>(null), [accept, setAccept] = useState(2);
  const [choices, setChoices] = useState<Choices>(readChoices);
  // The page can open before the server is ready, so it asks again until it has the kinds of machines.
  useEffect(() => {
    let timer = 0;
    const load = () => loadPacks().then((p) => { setPacks(p); setWaiting(""); }, (e: Error) => { setWaiting(e.message); timer = window.setTimeout(load, 3000); });
    load();
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    const go = () => { setPlace(place()); setMenu(false); window.scrollTo(0, 0); };
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);
  const choose = (next: Choices) => { setChoices(next); saveChoices(next); };
  const clear = () => { if (file) closeFile(file.id); setFile(null); setSample(undefined); setForm(EMPTY); setFound(null); setWork(null); setProblem(""); };
  const open: Open = async (name, read, example) => {
    if (busy) return;
    clear(); setBusy(name); setStep(packs.length ? 1 : 0); setMenu(false);
    try {
      if (!packs.length) setPacks(await loadPacks());
      setStep(1);
      const text = await read();
      setStep(2);
      const opened = await openFile(text), past = example?.past, from = parse(opened.from), to = parse(opened.to);
      setForm(past ? { ...EMPTY, name, note: past.note, pack: past.pack, column: past.options?.column ?? "", runs_when: past.options?.runs_when ?? "high", calm_until: past.calm_until, stops: past.stops, accept: past.accept, hours_needed: past.hours_needed }
        : { ...EMPTY, name, calm_until: write(from + (to - from) * 0.3) });
      setSample(example); setFile(opened);
    } catch (e) { setProblem((e as Error).message); } finally { setBusy(""); }
  };
  const openSample: OpenSample = (s) => open(`${s.file}.csv`, async () => { const r = await fetch(address(s)); if (!r.ok) throw new Error("The example could not be loaded. Check your internet connection."); return r.text(); }, s);
  const past = PAST.some(([p]) => p === page), at = past || (Monitor && page === "monitor") || page === "guide" ? page : "";
  const missing = <section className="empty"><h1>No result yet</h1><p>First tell us about the past of your machine.</p><a className="button" href="#/check">Your past</a></section>;
  const link = (to: string, name: string, here: boolean) => <a href={`#/${to}`} aria-current={here ? "page" : undefined}>{name}</a>;
  return (
    <div className="app">
      <header className="bar"><button aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><Menu /></button><a className="brand" href="#/"><Logo />Downtime Inspector</a></header>
      {menu && <div className="shade" onClick={() => setMenu(false)} />}
      <aside className={menu ? "side open" : "side"}>
        <a className="brand" href="#/"><Logo />Downtime Inspector</a>
        <button className="button new" disabled={!!busy} onClick={() => { clear(); setMenu(false); location.hash = "#/"; }}><Plus />New file</button>
        <h2 id="examples">Real example files</h2>
        <ul aria-labelledby="examples">{SAMPLES.map((s) => <li key={s.file} className={sample === s && !at ? "here" : ""}>
          <button disabled={!!busy} onClick={() => { location.hash = "#/"; openSample(s); }}><strong>{s.title}</strong><small>{s.about}</small></button>
          <a href={address(s)} download title="Download" aria-label={`Download ${s.file}.csv`}><Download /></a></li>)}</ul>
        <p className="hint"><a href="https://github.com/ubaidur404786/downtime-inspector/tree/main/samples">All files on GitHub</a></p>
        <nav aria-label="Pages">{link("", "Inspect a file", !at)}{link("check", "Past stops", past)}{Monitor && link("monitor", "Monitor", at === "monitor")}{link("guide", "Guide", at === "guide")}</nav>
        <p className="hint">{INSIDE ? "Your file stays in this browser. It is not sent anywhere." : at === "monitor" ? "Readings are saved on the computer where this program runs, and nowhere else." : "Your file stays in the memory of this computer's server and is not saved."} A help for planning repairs, not a safety system.</p>
      </aside>
      <main key={at}>
        {waiting && <p className="error" role="alert">{waiting}</p>}
        {past && <nav className="tabs page-tabs" aria-label="Past stops">{PAST.map(([p, name]) => <a key={p} href={`#/${p}`} aria-current={p === at ? "page" : undefined}>{name}</a>)}</nav>}
        {!at && <Inspect ready={!!packs.length} name={form.name} {...{ file, sample, busy, step, problem, open, found, setFound }} />}
        {at === "check" && <Check {...{ packs, file, form, setForm, open, openSample }} opening={busy} trouble={problem}
          onResult={(w) => { setWork({ ...w, round: (work?.round ?? 0) + 1 }); setAccept(w.form.accept); location.hash = "#/result"; }} />}
        {at === "result" && (work ? <ResultPage work={work} accept={accept} setAccept={setAccept} /> : missing)}
        {at === "warnings" && <Warnings work={work} accept={accept} detail={detail} missing={missing} choices={choices} choose={choose} />}
        {Monitor && at === "monitor" && <Suspense><Monitor tab={detail} detail={more} packs={packs} /></Suspense>}
        {at === "guide" && <Guide online={INSIDE} part={detail} />}
        {at === "report" && (work ? <Report work={work} accept={accept} choices={choices} packs={packs} /> : missing)}
      </main>
    </div>
  );
}
export type OpenSample = (s: Sample) => void;
