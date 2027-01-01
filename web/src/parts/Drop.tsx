/** Choose or drop one file. Used on the start page and on "Past stops". */
import { useRef, useState, type ReactNode } from "react";
import { INSIDE } from "../lib/source";
import { Upload } from "./Icons";

export type Open = (name: string, read: () => Promise<string>, sample?: import("../lib/samples").Sample) => void;

export function Drop({ open, busy, children }: { open: Open; busy: boolean; children?: ReactNode }) {
  const picker = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [many, setMany] = useState(false);
  const take = (files: FileList | null) => { const f = files?.[0]; setMany((files?.length ?? 0) > 1); if (f && files!.length === 1 && !busy) open(f.name, () => f.text()); };
  return (
    <section className={`drop${over ? " over" : ""}`} aria-label="Choose a file" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files); }}>
      <Upload />
      <p><strong>Drop your CSV file here</strong></p>
      <button className="button" disabled={busy} onClick={() => picker.current?.click()}>Choose a file</button>
      <input ref={picker} type="file" accept=".csv,.txt,.tsv,text/csv" hidden onChange={(e) => { take(e.target.files); e.target.value = ""; }} />
      <p className="hint">One file at a time: .csv, .tsv or .txt, up to 1 million lines.{INSIDE ? " It stays in your browser." : ""}</p>
      {many && <p className="error" role="alert">Please drop one file at a time.</p>}
      {children}
    </section>
  );
}

const LINES = [["time", "temperature", "pressure"], ["2026-01-05 00:00", "54.5", "8.91"], ["2026-01-05 00:10", "54.7", "8.89"], ["2026-01-05 00:20", "54.6", "8.93"], ["2026-01-05 00:30", "71.2", "6.40"]];
/** How a file must look, drawn like a spreadsheet. The README shows a picture of it. */
export function FileLook() {
  return (
    <figure className="look">
      <table aria-label="Example of a CSV file">
        <thead><tr><th aria-hidden="true" />{["A", "B", "C"].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{LINES.map((line, i) => <tr key={line[0]} className={i ? "" : "names"}><th scope="row">{i + 1}</th>{line.map((v) => <td key={v}>{v}</td>)}</tr>)}</tbody>
      </table>
      <figcaption>
        <ul>
          <li><strong>Line 1:</strong> the names of the columns</li>
          <li><strong>One column</strong> with date and time</li>
          <li><strong>One column for each sensor</strong>, only numbers. The first 8 are used</li>
          <li><strong>At least 60 lines</strong>, one for each moment</li>
        </ul>
      </figcaption>
    </figure>
  );
}
