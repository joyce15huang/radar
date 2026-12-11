// Trips: pure helpers, safe on client and server.
import { isSlot, timeSortKey, type ItinDay } from "./itinerary";

export const MODES = ["flight", "bus", "ferry", "train", "car", "taxi", "other"] as const;
export type Mode = (typeof MODES)[number];
export const MODE_LABEL: Record<Mode, string> = {
  flight: "Flight",
  bus: "Bus",
  ferry: "Ferry",
  train: "Train",
  car: "Car",
  taxi: "Taxi",
  other: "Other",
};

export interface Person {
  id: string;
  name: string;
}
export interface Stay {
  id: string;
  name: string;
  url: string | null;
  image: string | null;
  site: string | null;
  /** First night, counted from 0 (the night of day 1). */
  from: number;
  nights: number;
  /** Extra links (booking page, map) and screenshots (reservation), plus a short note. */
  links: string[];
  photos: string[];
  note: string | null;
  by: string;
}
export interface Leg {
  id: string;
  mode: Mode;
  /** "UA 1234", "ADO bus" … */
  title: string;
  from: string | null;
  to: string | null;
  /** Day index, 0 = day 1. */
  day: number;
  /** Departs (HH:MM). */
  time: string | null;
  /** Arrives (HH:MM). Earlier than the departure means the next day. */
  arrive: string | null;
  /** The viewer's own confirmation number for this ride (each person books their own seat). */
  myConf: string | null;
  by: string;
  riders: Person[];
}
export interface PlanItem {
  id: string;
  title: string;
  day: number;
  endDay: number;
  time: string | null;
  /** Where an item without a clock time sits in the day, in minutes (set where it was added or dropped). */
  pos: number | null;
  /** Written straight on the schedule (free text), not a booking: never listed under Bookings. */
  free: boolean;
  links: string[];
  photos: string[];
  note: string | null;
  by: string;
}

export const MAX_TRIP_DAYS = 30;
/** A photo we uploaded: "<login id>/<uuid>.jpg". */
export const PATH_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/;
const clip = (v: unknown, n: number): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "";
const isClock = (t: unknown): t is string => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const int = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : null;
const cleanTime = (t: unknown): string | null => (isClock(t) || isSlot(t) ? (t as string) : null);
export const httpUrl = (u: unknown): string | null => {
  if (typeof u !== "string") return null;
  try {
    const x = new URL(u.trim());
    return x.protocol === "https:" || x.protocol === "http:" ? x.toString().slice(0, 600) : null;
  } catch {
    return null;
  }
};

/** Notes, extra links and screenshots: shared by stays and plans. */
export function cleanExtras(r: Record<string, unknown>): { links: string[]; photos: string[]; note: string | null } {
  const links = Array.isArray(r.links) ? [...new Set(r.links.map(httpUrl).filter((u): u is string => !!u))].slice(0, 8) : [];
  const photos = Array.isArray(r.photos)
    ? [...new Set(r.photos.filter((x): x is string => typeof x === "string" && PATH_RE.test(x)))].slice(0, 8)
    : [];
  const note = typeof r.note === "string" ? r.note.replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, 500) || null : null;
  return { links, photos, note };
}

/** Stored shapes (trip_items.data), validated against the trip's length. */
export function cleanStayData(raw: unknown, days: number) {
  const r = (raw ?? {}) as Record<string, unknown>;
  const nights = Math.max(0, days - 1);
  const from = int(r.from, 0, nights - 1);
  const name = clip(r.name, 100);
  if (from === null || !name) return null;
  const n = int(r.nights, 1, nights - from) ?? 1;
  return { name, url: httpUrl(r.url), image: httpUrl(r.image), site: clip(r.site, 60) || null, from, nights: n, ...cleanExtras(r) };
}
export function cleanLegData(raw: unknown, days: number) {
  const r = (raw ?? {}) as Record<string, unknown>;
  const mode = (MODES as readonly string[]).includes(r.mode as string) ? (r.mode as Mode) : "other";
  const day = int(r.day, 0, days - 1);
  const title = clip(r.title, 80);
  const from = clip(r.from, 60) || null;
  const to = clip(r.to, 60) || null;
  if (day === null || (!title && !from && !to)) return null;
  const time = isClock(r.time) ? (r.time as string) : null;
  const arrive = isClock(r.arrive) ? (r.arrive as string) : null;
  return { mode, title, from, to, day, time, arrive, confs: cleanConfs(r.confs) };
}
/** Confirmation numbers by person: { "<profile id>": "ABC123" }. */
export function cleanConfs(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 50)) {
    const conf = clip(v, 40);
    if (/^[0-9a-f-]{36}$/.test(k) && conf) out[k] = conf;
  }
  return out;
}

export function cleanPlanData(raw: unknown, days: number) {
  const r = (raw ?? {}) as Record<string, unknown>;
  const day = int(r.day, 0, days - 1);
  const title = clip(r.title, 100);
  if (day === null || !title) return null;
  const endDay = int(r.endDay, day, days - 1) ?? day;
  const pos = typeof r.pos === "number" && Number.isFinite(r.pos) && r.pos >= 0 && r.pos <= 1440 ? Math.round(r.pos * 1000) / 1000 : null;
  return { title, day, endDay, time: cleanTime(r.time), pos, free: r.free === true, ...cleanExtras(r) };
}

/**
 * Put a stay on nights [from, from+nights). Anything already on those nights
 * gives them up: trimmed to what's left (the longer side), or removed.
 */
export function placeStay<T extends { id: string; from: number; nights: number }>(
  stays: T[],
  id: string,
  from: number,
  nights: number,
): { keep: T[]; trimmed: T[]; removed: string[] } {
  const end = from + nights;
  const keep: T[] = [];
  const trimmed: T[] = [];
  const removed: string[] = [];
  for (const s of stays) {
    if (s.id === id) continue;
    const sEnd = s.from + s.nights;
    if (sEnd <= from || s.from >= end) {
      keep.push(s);
      continue;
    }
    const left = Math.max(0, from - s.from);
    const right = Math.max(0, sEnd - end);
    if (left === 0 && right === 0) {
      removed.push(s.id);
      continue;
    }
    const t = left >= right ? { ...s, nights: left } : { ...s, from: end, nights: right };
    trimmed.push(t);
    keep.push(t);
  }
  return { keep, trimmed, removed };
}

export interface SchedItem {
  kind: "leg" | "plan";
  id: string;
  /** A one-day plan: can be dragged, and its time changed from the schedule. */
  movable?: boolean;
  pos?: number | null;
  /** Written on the schedule (not a booking): can be deleted from there. */
  free?: boolean;
  /** Unique per row (a ride can show up twice: depart and arrive). */
  key: string;
  time: string | null;
  title: string;
  sub: string;
  mode?: Mode;
  riders?: Person[];
  /** The viewer's confirmation number, on a ride's first row. */
  conf?: string;
}
export interface SchedDay {
  items: SchedItem[];
  /** Where people sleep tonight (none on the last day). */
  stay: Stay | null;
  /** The last day, or no night to fill. */
  lastDay: boolean;
}

export function legTitle(l: Pick<Leg, "mode" | "title" | "from" | "to">): string {
  const route = l.from && l.to ? `${l.from} → ${l.to}` : l.to ? `to ${l.to}` : l.from ? `from ${l.from}` : "";
  if (l.title && route) return `${l.title} · ${route}`;
  if (l.title) return l.title;
  return `${MODE_LABEL[l.mode]} ${route}`.trim();
}

/** Turn the pieces into one schedule, day by day. */
export function buildSchedule(days: number, stays: Stay[], legs: Leg[], plans: PlanItem[]): SchedDay[] {
  const out: SchedDay[] = Array.from({ length: days }, (_, d) => ({
    items: [],
    stay: stays.find((s) => d >= s.from && d < s.from + s.nights) ?? null,
    lastDay: d === days - 1,
  }));
  for (const l of legs) {
    if (l.day < 0 || l.day >= days) continue;
    const base = { kind: "leg" as const, id: l.id, mode: l.mode, riders: l.riders };
    if (!l.arrive) {
      out[l.day].items.push({ ...base, key: l.id, time: l.time, title: legTitle(l), sub: "", ...(l.myConf ? { conf: l.myConf } : {}) });
      continue;
    }
    // With an arrival time the ride shows twice: when it leaves, and when it lands.
    const what = l.title || MODE_LABEL[l.mode];
    out[l.day].items.push({
      ...base,
      key: `${l.id}:dep`,
      ...(l.myConf ? { conf: l.myConf } : {}),
      time: l.time,
      title: l.from ? `Depart ${l.from}` : `Depart · ${what}`,
      sub: [l.from ? what : "", l.to ? `to ${l.to}` : ""].filter(Boolean).join(" · "),
    });
    const nextDay = !!l.time && l.arrive < l.time;
    const d = l.day + (nextDay ? 1 : 0);
    if (d < days)
      out[d].items.push({
        ...base,
        key: `${l.id}:arr`,
        time: l.arrive,
        title: l.to ? `Arrive ${l.to}` : `Arrive · ${what}`,
        sub: [l.to ? what : "", nextDay ? "next day" : ""].filter(Boolean).join(" · "),
      });
  }
  for (const p of plans) {
    const span = p.endDay - p.day + 1;
    for (let d = Math.max(0, p.day); d <= Math.min(days - 1, p.endDay); d++) {
      out[d].items.push({
        kind: "plan",
        id: p.id,
        key: `${p.id}:${d}`,
        movable: p.endDay === p.day,
        pos: p.pos,
        free: p.free,
        time: p.time,
        title: p.title,
        sub: span > 1 ? `${d - p.day + 1} of ${span}` : "",
      });
    }
  }
  for (const day of out) day.items = stableSort(day.items, (a, b) => schedKey(a) - schedKey(b));
  return out;
}

/** What the calendar shows for a trip (events.itinerary). */
export function toItinDays(s: SchedDay[]): ItinDay[] {
  return s.map((d) => ({
    items: d.items.map((it) => ({
      time: it.time,
      title: (it.sub ? `${it.title} · ${it.sub}` : it.title).slice(0, 80),
      place: null,
    })),
    ...(d.stay ? { stay: d.stay.name.slice(0, 80) } : {}),
    ordered: true,
  }));
}

// ---------- The itinerary post ----------
export interface Run {
  text: string;
  b?: true;
  i?: true;
  href?: string;
}
export type Block =
  | { t: "p" | "h" | "quote"; runs: Run[] }
  | { t: "ul"; items: Run[][] }
  | { t: "img"; path: string; caption: string };

export const MAX_BLOCKS = 300;
const MAX_CHARS = 30_000;

function cleanRuns(raw: unknown, budget: { left: number }): Run[] {
  if (!Array.isArray(raw)) return [];
  const out: Run[] = [];
  for (const r of raw.slice(0, 200)) {
    const o = (r ?? {}) as Record<string, unknown>;
    if (typeof o.text !== "string" || budget.left <= 0) continue;
    const text = o.text.replace(/[\u0000-\u0008\u000b-\u001f]/g, "").slice(0, budget.left);
    if (!text) continue;
    budget.left -= text.length;
    const run: Run = { text };
    if (o.b === true) run.b = true;
    if (o.i === true) run.i = true;
    const href = httpUrl(o.href);
    if (href) run.href = href;
    const prev = out[out.length - 1];
    if (prev && prev.b === run.b && prev.i === run.i && prev.href === run.href) prev.text += run.text;
    else out.push(run);
  }
  return out;
}
const hasText = (runs: Run[]) => runs.some((r) => r.text.trim());

export function cleanPost(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  const budget = { left: MAX_CHARS };
  const out: Block[] = [];
  for (const b of raw.slice(0, MAX_BLOCKS)) {
    const o = (b ?? {}) as Record<string, unknown>;
    if (o.t === "p" || o.t === "h" || o.t === "quote") {
      const runs = cleanRuns(o.runs, budget);
      if (hasText(runs)) out.push({ t: o.t, runs });
    } else if (o.t === "ul" && Array.isArray(o.items)) {
      const items = o.items.slice(0, 100).map((it) => cleanRuns(it, budget)).filter(hasText);
      if (items.length) out.push({ t: "ul", items });
    } else if (o.t === "img" && typeof o.path === "string" && PATH_RE.test(o.path)) {
      out.push({ t: "img", path: o.path, caption: clip(o.caption, 200) });
    }
  }
  return out;
}

export interface PostDoc {
  title: string;
  blocks: Block[];
}
/** Stored as { title, blocks }; an older bare array still reads. */
export function cleanPostDoc(raw: unknown): PostDoc {
  if (Array.isArray(raw)) return { title: "", blocks: cleanPost(raw) };
  const r = (raw ?? {}) as Record<string, unknown>;
  return { title: clip(r.title, 120), blocks: cleanPost(r.blocks) };
}

const runsText = (runs: Run[]) => runs.map((r) => r.text).join("");
export function postStats(blocks: Block[]) {
  let words = 0;
  let photos = 0;
  for (const b of blocks) {
    if (b.t === "img") photos++;
    else if (b.t === "ul") words += b.items.map(runsText).join(" ").split(/\s+/).filter(Boolean).length;
    else words += runsText(b.runs).split(/\s+/).filter(Boolean).length;
  }
  return { words, photos, minutes: Math.max(1, Math.round(words / 220)) };
}
/** First photo: the trip's cover. */
export const postCover = (blocks: Block[]) => (blocks.find((b) => b.t === "img") as { path: string } | undefined)?.path ?? null;
/** First paragraph: the trip's intro. */
export function postIntro(blocks: Block[]): string {
  const p = blocks.find((b) => b.t === "p") as { runs: Run[] } | undefined;
  return p ? runsText(p.runs).slice(0, 280) : "";
}
export const postTitle = (blocks: Block[]) => {
  const h = blocks.find((b) => b.t === "h") as { runs: Run[] } | undefined;
  return h ? runsText(h.runs).slice(0, 100) : "";
};

/**
 * Read a typed time: "5:08p", "5:08 PM", "8:45a", "17:08", "508p", "5p", "noon".
 * Returns "HH:MM" (24h) or null.
 */
export function parseClock(raw: string): string | null {
  const v = raw.trim().toLowerCase().replace(/\./g, "").replace(/\s+/g, "");
  if (!v) return null;
  if (v === "noon") return "12:00";
  if (v === "midnight") return "00:00";
  const m = v.match(/^(\d{1,2})(?::?(\d{2}))?(a|am|p|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  const ap = m[3]?.[0];
  if (min > 59) return null;
  if (ap) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ap === "p" ? 12 : 0);
  } else if (h > 23) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
/** "17:08" → "5:08p"; "08:00" → "8a". Slots read as words. */
export function shortTime(t: string | null): string {
  if (!t) return "";
  if (isSlot(t)) return SLOT_LABEL[t];
  if (!isClock(t)) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
}

// ---------- Order within a day ----------
// Items with a clock time sit at that time. Items without one sit where they were
// added or dropped: a hidden position in minutes (`pos`). Older items may carry a
// rough part of the day ("morning"…); those still show their word.
export const SLOT_LABEL: Record<string, string> = { morning: "Morning", afternoon: "Afternoon", night: "Evening" };
const SLOT_POS: Record<string, number> = { morning: 9 * 60, afternoon: 13 * 60, night: 18 * 60 };
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const isClockTime = isClock;

/** Where an item sits in the day, in minutes. */
export function schedKey(it: { time: string | null; pos?: number | null }): number {
  const t = it.time;
  if (t && isClock(t)) return minutesOf(t);
  if (typeof it.pos === "number") return it.pos;
  if (t && SLOT_POS[t] !== undefined) return SLOT_POS[t];
  return 24 * 60; // no time and never placed: end of the day
}
function stableSort<T>(a: T[], cmp: (x: T, y: T) => number): T[] {
  return a.map((v, i) => [v, i] as const).sort((x, y) => cmp(x[0], y[0]) || x[1] - y[1]).map((x) => x[0]);
}

/** A new row goes right after the day's last item (9:00 when the day is empty). */
export function nextPos(items: { time: string | null; pos?: number | null }[]): number {
  if (!items.length) return 9 * 60;
  const last = Math.max(...items.map(schedKey));
  return last >= 1439 ? (last + 1440) / 2 : last + 1;
}

export interface DropItem {
  id: string;
  time: string | null;
  pos?: number | null;
}
/**
 * Move an item within a day's list. Its clock time stays if it still fits between
 * the new neighbours; otherwise the time is cleared and it keeps the spot it was dropped in.
 */
export function applyDrop(items: DropItem[], from: number, to: number): { id: string; time: string | null; pos: number | null } | null {
  const list = items.slice();
  const [moved] = list.splice(from, 1);
  if (!moved) return null;
  const at = Math.max(0, Math.min(list.length, to));
  const prev = list[at - 1];
  const next = list[at];
  const lo = prev ? schedKey(prev) : null;
  const hi = next ? schedKey(next) : null;
  const t = moved.time && isClock(moved.time) ? minutesOf(moved.time) : null;
  if (t !== null && (lo === null || t >= lo) && (hi === null || t <= hi)) return { id: moved.id, time: moved.time, pos: null };
  const pos =
    lo !== null && hi !== null ? (lo + hi) / 2 : lo !== null ? Math.min(lo + 1, (lo + 1440) / 2) : hi !== null ? Math.max(hi - 1, hi / 2) : 9 * 60;
  return { id: moved.id, time: null, pos: Math.round(pos * 1000) / 1000 };
}

/**
 * A heading that names trip days: "Day 1", "Day 1 — getting there", "Days 2–4", "Day 2-4".
 * Returns the 0-based [first, last] days it covers, or null.
 */
export function dayRange(heading: string, days: number): [number, number] | null {
  const m = heading.match(/^\s*days?\s+(\d{1,2})(?:\s*(?:-|–|—|to|&|and)\s*(\d{1,2}))?(?!\d)/i);
  if (!m) return null;
  const a = Number(m[1]);
  const b = m[2] ? Number(m[2]) : a;
  if (a < 1 || b < a || b > days) return null;
  return [a - 1, b - 1];
}
