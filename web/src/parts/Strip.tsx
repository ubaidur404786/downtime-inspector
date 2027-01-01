/** The paper strip of a recorder: readings in blue ink, warnings under a yellow marker, stops on the lane below. */
import { useEffect, useMemo, useRef, useState } from "react";
import type { Series } from "../lib/source";
import { moment, ticks, type View } from "../lib/time";
import { number } from "../lib/words";

export interface Mark extends View { false?: boolean; key: string; label?: string; /** written on the strip */ tag?: string; chosen?: boolean }
interface Props {
  series?: Series; view: View; label: string; height?: number; marks?: Mark[]; stops?: View[]; usual?: number; calmUntil?: number;
  /** readings are counted, they have no dates */ counted?: boolean; onMark?: (key: string) => void; /** drag over the strip */ onZoom?: (view: View) => void;
}

/** Down to the lowest and up to the highest reading of each slot. The pen lifts at a pause. */
export function linePath({ time, low, high }: Series, x: (t: number) => number, y: (v: number) => number) {
  let path = "", pen = "M";
  time.forEach((t, i) => {
    const a = low[i], b = high[i];
    if (a === null || b === null) { pen = "M"; return; }
    path += `${pen}${x(t).toFixed(1)} ${y(a).toFixed(1)}`;
    if (a !== b || pen === "M") path += `L${x(t).toFixed(1)} ${y(b).toFixed(1)}`;
    pen = "L";
  });
  return path;
}

/** The name of a mark above it. Where there is no room, only its number, and then nothing. */
export function placeTags(marks: { key: string; tag: string; at: number }[], width: number) {
  const out: { key: string; text: string; at: number }[] = [];
  let free = 0;
  const sorted = [...marks].sort((a, b) => a.at - b.at);
  sorted.forEach((m, i) => {
    const next = sorted[i + 1]?.at ?? width, short = m.tag.split(" ")[0];
    const long = m.tag.length * 7.4, at = Math.min(m.at, width - long);
    if (at >= free && (at + long <= next || i === sorted.length - 1)) { out.push({ key: m.key, text: m.tag, at }); free = at + long + 6; }
    else if (m.at >= free) { out.push({ key: m.key, text: short, at: Math.min(m.at, width - 16) }); free = m.at + short.length * 8 + 6; }
  });
  return out;
}

export function Strip({ series, view, label, height = 260, marks = [], stops, usual, calmUntil, counted, onMark, onZoom }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0), [hover, setHover] = useState<number | null>(null), [drag, setDrag] = useState<number | null>(null);
  useEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const lane = stops ? 34 : 0, top = 26, bottom = 26, plot = height - top - bottom - lane, floor = top + plot;
  const [min, max, lowest, highest] = useMemo(() => {
    const all = [...(series?.low ?? []), ...(series?.high ?? []), ...(usual === undefined ? [] : [usual])].filter((v) => v !== null);
    if (!all.length) return [0, 1, 0, 1];
    const a = all.reduce((m, v) => Math.min(m, v)), b = all.reduce((m, v) => Math.max(m, v)), room = (b - a || Math.abs(b) * 0.1 || 1) * 0.06;
    return [a - room, b + room, a, b];
  }, [series, usual]);
  const x = (t: number) => ((t - view.from) / (view.to - view.from)) * width, y = (v: number) => top + (1 - (v - min) / (max - min)) * plot;
  const path = useMemo(() => (series && width ? linePath(series, x, y) : ""), [series, width, view.from, view.to, min, max, height, lane]);
  const place = (b: View, least: number) => { const a = Math.max(0, x(b.from)), w = Math.max(least, Math.min(width, x(b.to)) - a); return { x: Math.min(a, width - w), width: w }; };
  const seen = marks.filter((m) => m.to >= view.from && m.from <= view.to);
  const tags = placeTags(seen.filter((m) => m.tag).map((m) => ({ key: m.key, tag: m.tag!, at: place(m, 5).x })), width);
  const near = hover === null || !series?.time.length ? null : series.time.reduce((best, t, i) => (Math.abs(t - hover) < Math.abs(series.time[best] - hover) ? i : best), 0);
  const when = (t: number) => (counted ? `Reading ${t}` : moment(t));
  return (
    <div className="chart">
      <div ref={box} className="strip" style={{ height }}>
        {width > 0 && (
          <svg width={width} height={height} role="img" aria-label={label} className={onZoom && "zooms"} onPointerLeave={() => setHover(null)}
            onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setHover(view.from + ((e.clientX - r.left) / r.width) * (view.to - view.from)); }}
            onPointerDown={onZoom && ((e) => { if (e.pointerType === "mouse" && e.button === 0) { const r = e.currentTarget.getBoundingClientRect(); setDrag(view.from + ((e.clientX - r.left) / r.width) * (view.to - view.from)); } })}
            onPointerUp={onZoom && (() => { if (drag !== null && hover !== null && Math.abs(x(hover) - x(drag)) > 8) onZoom({ from: Math.min(drag, hover), to: Math.max(drag, hover) }); setDrag(null); })}>
            <defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="#fff" /><line x1="0" x2="0" y1="0" y2="7" stroke="#6b7c8c" strokeWidth="3" /></pattern></defs>
            {calmUntil !== undefined && <g className="calm"><rect x={0} width={Math.max(0, x(calmUntil))} y={top - 6} height={plot + 12} /><line x1={x(calmUntil)} x2={x(calmUntil)} y1={top - 6} y2={floor + 6} />
              {x(calmUntil) > 76 && <text x={6} y={15} className="tag">Calm time</text>}</g>}
            {seen.map((m) => <rect key={m.key} className={`${m.false ? "false" : "marker"}${m.chosen ? " chosen" : ""}`} y={top - 6} height={plot + 12} {...place(m, 5)} onClick={onMark && (() => onMark(m.key))}><title>{m.label}</title></rect>)}
            {tags.map(({ key, text, at }) => <text key={key} x={at} y={15} className="tag">{text}</text>)}
            {drag !== null && hover !== null && <rect className="picked" x={Math.min(x(drag), x(hover))} width={Math.abs(x(hover) - x(drag))} y={top - 6} height={plot + 12} />}
            {usual !== undefined && <g className="usual"><line x1={0} x2={width} y1={y(usual)} y2={y(usual)} /><text x={width - 8} y={y(usual) - 6} textAnchor="end">Usual {number(usual)}</text></g>}
            <path d={path} className="pen" />
            {ticks(view, width, counted).map(({ at, text }) => x(at) > 24 && x(at) < width - 24 && <g key={at} className="tick"><line x1={x(at)} x2={x(at)} y1={floor + 6} y2={floor + 11} /><text x={x(at)} y={floor + 23} textAnchor="middle">{text}</text></g>)}
            {(series?.time.length ? [...new Set([lowest, highest])] : []).filter((v) => usual === undefined || Math.abs(y(v) - y(usual)) > 14).map((v) => <text key={v} x={6} y={y(v) + 4}>{number(v)}</text>)}
            {stops && <g className="lane"><rect y={height - lane} width={width} height={lane} className="lane-back" /><text x={6} y={height - 12}>Your stops</text>{stops.map((s) => <rect key={s.from} className="stop" y={height - 24} height={16} rx={2} {...place(s, 6)} />)}</g>}
            {near !== null && <line className="cross" x1={x(series!.time[near])} x2={x(series!.time[near])} y1={top - 6} y2={floor + 6} />}
          </svg>
        )}
        {!series && <p className="nothing">Drawing the readings</p>}
        {series && !series.time.length && <p className="nothing">No readings in this stretch</p>}
      </div>
      <p className="told" aria-hidden="true">{near !== null && series ? <><strong>{when(series.time[near])}</strong> {series.low[near] === null ? "no readings" : series.low[near] === series.high[near] ? number(series.low[near]!) : `${number(series.low[near]!)} to ${number(series.high[near]!)}`}</>
        : counted ? "Move over the strip to read a value" : `${moment(view.from)} to ${moment(view.to)}`}</p>
    </div>
  );
}
