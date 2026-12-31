import { useEffect, useState } from "react";
import { series, type Series } from "../lib/source";

/** Readings of one sensor for a chart. Empty while they load, so an old line is never shown under a new name. */
export function useSeries(file: string, sensor: string | undefined, start?: string, end?: string, round = 0) {
  const key = [file, sensor, start, end, round].join("|");
  const [got, setGot] = useState<{ key: string; series: Series }>();
  useEffect(() => {
    let current = true;
    if (sensor) series(file, sensor, start, end).then((s) => current && setGot({ key, series: s }), () => current && setGot({ key, series: { time: [], low: [], high: [] } }));
    return () => { current = false; };
  }, [key]);
  return got?.key === key ? got.series : undefined;
}
