import { Suspense, lazy, useEffect, useState } from "react";
import { EXAMPLE_PRICES } from "./lib/samples";
import type { OpenFile, Pack, Prices, Result, Stop } from "./lib/source";
import { INSIDE, packs as loadPacks } from "./lib/source";
import { readChoices, saveChoices, type Choices } from "./lib/words";
import { Check } from "./pages/Check";
import { Guide } from "./pages/Guide";
import { Report } from "./pages/Report";
import { ResultPage } from "./pages/Result";
import { Warnings } from "./pages/Warnings";

/** Everything the user typed. It stays while they move between the pages. */
export interface Form {
  name: string; note: string; pack: string; column: string; runs_when: "high" | "low"; calm_until: string;
  stops: Stop[]; accept: number; hours_needed: number; use_prices: boolean; prices: Prices; currency: string;
}
export const EMPTY: Form = { name: "", note: "", pack: "general", column: "", runs_when: "high", calm_until: "", stops: [], accept: 2, hours_needed: 4, use_prices: false, prices: EXAMPLE_PRICES, currency: "EUR" };
/** `example`: the prices were not changed, so every amount is marked as an example. */
export interface Work { file: OpenFile; form: Form; result: Result; example: boolean; round: number }

const PAGES = [["check", "Check my data"], ["result", "Result"], ["warnings", "Warnings"], ["report", "Report"]] as const;
/** Not in the online version: a browser cannot watch a machine. */
const Monitor = import.meta.env.MODE === "pages" ? null : lazy(() => import("./pages/monitor/Monitor"));
const place = () => location.hash.replace(/^#\/?/, "").split("/");

export function App() {
  const [[page = "check", detail, more], setPlace] = useState(place);
  const [packs, setPacks] = useState<Pack[]>([]), [problem, setProblem] = useState("");
  const [file, setFile] = useState<OpenFile | null>(null), [form, setForm] = useState(EMPTY);
  const [work, setWork] = useState<Work | null>(null), [accept, setAccept] = useState(2);
  const [choices, setChoices] = useState<Choices>(readChoices);
  // The page can open before the server is ready, so it asks again until it has the kinds of machines.
  useEffect(() => {
    let timer = 0;
    const load = () => loadPacks().then((p) => { setPacks(p); setProblem(""); }, (e: Error) => { setProblem(e.message); timer = window.setTimeout(load, 3000); });
    load();
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    const go = () => { setPlace(place()); window.scrollTo(0, 0); };
    addEventListener("hashchange", go);
    return () => removeEventListener("hashchange", go);
  }, []);
  const choose = (next: Choices) => { setChoices(next); saveChoices(next); };
  const at = PAGES.some(([p]) => p === page) || (Monitor && page === "monitor") || page === "guide" ? page : "check";
  const missing = <section className="empty"><h1>No result yet</h1><p>Check a file first. You can also start with an example, it takes a few seconds.</p><a className="button" href="#/check">Check my data</a></section>;
  return (
    <>
      <header className="top">
        <a className="brand" href="#/check"><svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="6" fill="#e3f0e8" /><rect x="13" y="2" width="9" height="28" fill="#ffe14a" /><path d="M2 19h9l3 3 4-16 4 18 2-5h6" fill="none" stroke="#1d57c4" strokeWidth="3" strokeLinejoin="round" /></svg>Downtime Inspector</a>
        <nav aria-label="Pages">{PAGES.map(([p, name]) => <a key={p} href={`#/${p}`} aria-current={p === at ? "page" : undefined}>{name}</a>)}{Monitor && <a href="#/monitor" aria-current={at === "monitor" ? "page" : undefined}>Monitor</a>}<a href="#/guide" aria-current={at === "guide" ? "page" : undefined}>Guide</a></nav>
      </header>
      <main key={at}>
        {problem && <p className="error" role="alert">{problem}</p>}
        {INSIDE && !packs.length && !problem && <p className="loading busy" role="status">Loading the calculator into your browser. The first time this can take up to a minute, later only seconds.</p>}
        {at === "check" && <Check packs={packs} file={file} form={form} setFile={setFile} setForm={setForm}
          onResult={(w) => { setWork({ ...w, round: (work?.round ?? 0) + 1 }); setAccept(w.form.accept); location.hash = "#/result"; }} />}
        {at === "result" && (work ? <ResultPage work={work} accept={accept} setAccept={setAccept} /> : missing)}
        {at === "warnings" && <Warnings work={work} accept={accept} detail={detail} missing={missing} choices={choices} choose={choose} />}
        {Monitor && at === "monitor" && <Suspense><Monitor tab={detail} detail={more} packs={packs} /></Suspense>}
        {at === "guide" && <Guide online={INSIDE} part={detail} />}
        {at === "report" && (work ? <Report work={work} accept={accept} choices={choices} packs={packs} /> : missing)}
      </main>
      <footer>A help for planning repairs. It is not a safety system. {INSIDE ? "Your file stays in this browser. It is not sent anywhere." : at === "monitor" ? "The readings of your machines are saved on the computer where this program runs, and nowhere else." : "Your file stays in the memory of this computer's server and is not saved."} <a href="https://github.com/ubaidur404786/downtime-inspector">Code</a></footer>
    </>
  );
}
