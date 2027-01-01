/** One file that can be saved or sent: the charts with their labels and the answer. */
import { jsPDF } from "jspdf";
import type { Found } from "../App";
import { when } from "../pages/Inspect";
import { linePath, placeTags } from "../parts/Strip";
import { compareKnown, type Sample } from "./samples";
import { series, type OpenFile } from "./source";
import { date, parse } from "./time";
import { count, number } from "./words";

const LEFT = 15, WIDE = 180, END = 280;
/** The built-in letters of a PDF know only western characters. */
const plain = (text: string) => text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, "?");

export async function pdf({ file, name, sample, found }: { file: OpenFile; name: string; sample?: Sample; found: Found }) {
  const paper = new jsPDF(), from = parse(file.from), to = parse(file.to), span = to - from || 1;
  let y = 20;
  const room = (need: number) => { if (y + need > END) { paper.addPage(); y = 20; } };
  const write = (text: string, size = 10, bold = false, left = LEFT, wide = WIDE) => {
    paper.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
    const lines: string[] = paper.splitTextToSize(plain(text), wide), line = size * 0.45;
    for (const one of lines) { room(line); paper.text(one, left, y); y += line; }
  };
  paper.setTextColor(20, 40, 60);
  write(`What is unusual in ${name}`, 17, true); y += 2;
  write(`${count(file.rows, "reading")}${file.dated ? ` from ${date(from)} to ${date(to)}` : ""}. ${found.findings.length ? `${count(found.findings.length, "unusual place")} found.` : "Nothing unusual found."}`, 11); y += 4;
  // Sensors with a finding first. Four charts are enough for a report.
  const first = new Set(found.findings.map((f) => f.sensor)), sensors = [...file.columns].sort((a, b) => +first.has(b) - +first.has(a) || +file.switches.includes(a) - +file.switches.includes(b)).slice(0, 4);
  for (const sensor of sensors) {
    const line = await series(file.id, sensor), high = sensors.length > 2 ? 32 : 50;
    room(high + 16);
    write(sensor, 10, true); y += 4;
    const values = [...line.low, ...line.high].filter((v) => v !== null), min = values.reduce((a, b) => Math.min(a, b), Infinity), max = values.reduce((a, b) => Math.max(a, b), -Infinity), top = y;
    const px = (t: number) => LEFT + ((t - from) / span) * WIDE, py = (v: number) => top + high - 1.5 - ((v - min) / (max - min || 1)) * (high - 3);
    paper.setFillColor(230, 241, 234).rect(LEFT, top, WIDE, high, "F");
    const marks = found.findings.flatMap((f, i) => (f.sensors.includes(sensor) ? [{ key: String(i), tag: f.sensor === sensor ? `${i + 1} ${f.type}` : `${i + 1}`, a: px(parse(f.since)), b: px(parse(f.until)) }] : []));
    paper.setFillColor(255, 225, 74);
    for (const m of marks) paper.rect(Math.min(m.a, LEFT + WIDE - 1), top, Math.max(1, m.b - m.a), high, "F");
    paper.setDrawColor(29, 87, 196).setLineWidth(0.25);
    let pen: [number, number] | null = null;
    for (const [, kind, a, b] of linePath(line, px, py).matchAll(/([ML])(-?[\d.]+) (-?[\d.]+)/g)) { if (kind === "L" && pen) paper.line(pen[0], pen[1], +a, +b); pen = [+a, +b]; }
    paper.setFont("helvetica", "bold").setFontSize(7);
    // The same placing as on the screen, where 1 mm here is about 4.5 pixels there.
    for (const t of placeTags(marks.map((m) => ({ key: m.key, tag: m.tag, at: (m.a - LEFT) * 4.5 })), WIDE * 4.5)) paper.text(t.text, LEFT + t.at / 4.5, top - 1);
    paper.setFont("helvetica", "normal").setFontSize(7);
    if (values.length) { paper.text(number(max), LEFT + WIDE + 1, top + 3.5); paper.text(number(min), LEFT + WIDE + 1, top + high - 1.5); }
    paper.text(file.dated ? date(from) : "Reading 1", LEFT, top + high + 3.5); paper.text(file.dated ? date(to) : `Reading ${file.rows}`, LEFT + WIDE, top + high + 3.5, { align: "right" });
    y = top + high + 11;
  }
  const columns = [LEFT, LEFT + 25, LEFT + 62];
  const row = (cells: string[], bold = false) => {
    paper.setFontSize(9.5).setFont("helvetica", "normal");
    const lines: string[] = paper.splitTextToSize(plain(cells[2]), WIDE - 64); room(lines.length * 4.5 + 4);
    paper.setFont("helvetica", "bold").text(cells[0], columns[0], y).text(cells[1], columns[1], y);
    paper.setFont("helvetica", bold ? "bold" : "normal").text(lines, columns[2], y);
    y += lines.length * 4.5; paper.setDrawColor(200, 210, 208).setLineWidth(0.2).line(LEFT, y - 1.5, LEFT + WIDE, y - 1.5); y += 3.5;
  };
  row(["Label", "Type", "Explanation"], true);
  found.findings.forEach((f, i) => row([f.label, `${i + 1} ${f.type}`, `${when(f, !file.dated)}. ${f.explanation}`]));
  if (found.normal_percent !== null) row(["Normal", found.findings.length ? "All the rest" : "Usual", `${found.normal_percent}% of the readings are in their usual range.`]);
  y += 3;
  if (sample) {
    const known = compareKnown(sample.known, found.findings);
    write(`The source reports ${count(known.length, "event")}, we found ${known.filter((k) => k.found).length}`, 10, true); y += 1;
    for (const k of known) write(`${k.found ? "Found" : "Missed"}: ${k.what}, ${date((parse(k.from) + parse(k.to)) / 2)}`, 9);
    write(`Data: ${sample.source}, ${sample.url}`, 9); y += 3;
  }
  for (const n of [...file.notes, ...found.notes]) write(n, 9);
  write(`${found.how} This looks back and does not know the reason. It is a help for planning repairs, not a safety system.`, 9); y += 2;
  write("Made with Downtime Inspector, https://ubaidur404786.github.io/downtime-inspector/", 8);
  return paper.output("blob");
}
