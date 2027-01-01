/** Times of the readings have no zone. They are handled as UTC everywhere, so no computer shifts them. */
export const HOUR = 3600000, DAY = 24 * HOUR;
export interface View { from: number; to: number }
export const parse = (text: string) => Date.parse(`${text.replace(/Z$/, "")}Z`);
/** For the API and for input fields: 2026-03-10T14:00 */
export const write = (t: number) => new Date(t).toISOString().slice(0, 16);
const format = (options: Intl.DateTimeFormatOptions) => { const f = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }); return (t: number) => f.format(t); };
/** With seconds, for zooming. */
export const exact = (t: number) => new Date(t).toISOString().slice(0, 19);
export const day = format({ day: "numeric", month: "short" });
export const date = format({ day: "numeric", month: "short", year: "numeric" });
export const clock = format({ hour: "2-digit", minute: "2-digit" });
export const moment = (t: number) => `${day(t)}, ${clock(t)}`;

const STEPS = [1000, 5000, 15000, 60000, 5 * 60000, 10 * 60000, 30 * 60000, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 7 * DAY, 14 * DAY];
/** Places and words for the time axis, about one for each 90 pixels. */
export function ticks({ from, to }: View, width: number, counted = false) {
  const room = Math.max(2, width / 90), steps = counted ? [1, 2, 5].flatMap((n) => [0, 1, 2, 3, 4, 5].map((p) => n * 10 ** p)).sort((a, b) => a - b) : STEPS;
  const step = steps.find((s) => (to - from) / s <= room) ?? Math.ceil((to - from) / room / DAY) * DAY;
  const out: { at: number; text: string }[] = [];
  for (let at = Math.ceil(from / step) * step; at <= to; at += step) out.push({ at, text: counted ? at.toLocaleString("en-US") : at % DAY === 0 ? day(at) : clock(at) });
  return out;
}
