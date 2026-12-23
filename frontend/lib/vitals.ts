export type VitalKind = "weight" | "blood_pressure" | "pulse";

export interface Reading {
  id: string;
  kind: VitalKind;
  value: number;
  diastolic: number | null;
  measured_at: string;
  source: string;
}

export interface Vitals {
  kind: VitalKind;
  unit: string;
  days: number;
  total: number;
  readings: Reading[];
}

export const KINDS: Array<{ value: VitalKind; label: string }> = [
  { value: "blood_pressure", label: "Blood pressure" },
  { value: "weight", label: "Weight" },
  { value: "pulse", label: "Pulse" },
];

export const readingText = (r: Pick<Reading, "value" | "diastolic">, unit: string) =>
  `${r.value}${r.diastolic === null ? "" : `/${r.diastolic}`} ${unit}`;

export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/** Now, or any time, as the value of a datetime-local field: the clock on this device. */
export function localInput(d: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Points for the chart, spaced by time. `lower` is only filled for blood pressure. */
export function vitalsGeometry(readings: Reading[], w: number, h: number, pad = 24) {
  const all = readings.flatMap((r) => (r.diastolic === null ? [r.value] : [r.value, r.diastolic]));
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const room = (high - low) * 0.1 || 1;
  const times = readings.map((r) => Date.parse(r.measured_at));
  const [first, last] = [times[0]!, times[times.length - 1]!];
  const x = (t: number) => (last === first ? w / 2 : pad + ((t - first) / (last - first)) * (w - 2 * pad));
  const y = (v: number) => h - pad - ((v - low + room) / (high - low + 2 * room)) * (h - 2 * pad);
  const upper = readings.map((r, i) => ({ x: x(times[i]!), y: y(r.value) }));
  const lower = readings.flatMap((r, i) => (r.diastolic === null ? [] : [{ x: x(times[i]!), y: y(r.diastolic) }]));
  return { low, high, upper, lower };
}
