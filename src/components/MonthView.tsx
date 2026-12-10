"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { DigestCardData } from "@/lib/types";
import { cardIso, dayInTz } from "@/lib/calendarSort";
import { labelHasTime } from "@/lib/localDateTime";
import { addDays, type Trip } from "@/lib/itinerary";

interface DayItem {
  key: string;
  title: string;
  time: string;
  sort: number;
  href: string | null;
  maybe: boolean;
}
interface TripBar {
  trip: Trip;
  index: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const fmtYmd = (day: string, o: Intl.DateTimeFormatOptions) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(new Date(Date.UTC(y, m - 1, d, 12)));
};

function timeOf(iso: string | undefined, tz: string): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date(t));
  } catch {
    return "";
  }
}

/** A month at a glance: dots for plans, a bar across trip days. Tap a day to list it. */
export function MonthView({ cards, tz, trips }: { cards: DigestCardData[]; tz: string; trips: Record<string, Trip> }) {
  const today = dayInTz(Date.now(), tz) ?? new Date().toISOString().slice(0, 10);
  const [ty, tm] = today.split("-").map(Number);
  const [month, setMonth] = useState<[number, number]>([ty, tm]);
  const [selected, setSelected] = useState(today);

  // Plans by day, and which trip (if any) covers each day.
  const { byDay, tripOn } = useMemo(() => {
    const byDay = new Map<string, DayItem[]>();
    const tripOn = new Map<string, TripBar>();
    for (const t of Object.values(trips)) {
      for (let i = 0; i < t.days.length; i++) {
        const d = addDays(t.start, i);
        if (!tripOn.has(d)) tripOn.set(d, { trip: t, index: i });
      }
    }
    for (const c of cards) {
      if (c.type === "social_invite" && c.eventId && trips[c.eventId]) continue; // drawn as a bar
      const iso = cardIso(c);
      const day = iso ? dayInTz(iso, tz) : null;
      if (!day) continue;
      const title = c.type === "social_invite" ? c.eventTitle : "title" in c ? c.title : "";
      const label = c.type === "social_invite" ? c.eventTime : c.type === "calendar_radar" ? c.time : "";
      const time = label && labelHasTime(label) ? timeOf(iso, tz) : "";
      const openPostId = c.type === "calendar_radar" ? c.openPostId : undefined;
      const eventId = c.type === "social_invite" ? c.eventId : undefined;
      const list = byDay.get(day) ?? [];
      list.push({
        key: c.id,
        title: title || "Plan",
        time,
        sort: time ? Date.parse(iso!) : 0,
        href: eventId ? `/event/${eventId}` : openPostId ? `/p/${openPostId}` : null,
        maybe: c.status === "pending" || !!openPostId,
      });
      byDay.set(day, list);
    }
    for (const l of byDay.values()) l.sort((a, b) => a.sort - b.sort);
    return { byDay, tripOn };
  }, [cards, tz, trips]);

  const [y, m] = month;
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const inMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: inMonth }, (_, i) => ymd(y, m, i + 1))];
  while (cells.length % 7) cells.push(null);
  const shift = (k: number) => {
    const t = y * 12 + (m - 1) + k;
    setMonth([Math.floor(t / 12), (t % 12) + 1]);
  };

  const items = byDay.get(selected) ?? [];
  const bar = tripOn.get(selected);

  return (
    <div>
      <div className="rounded-[18px] bg-white px-2 pb-2 pt-3 shadow-[0_8px_24px_rgba(80,50,35,0.07)]">
        <div className="flex items-center justify-between px-2 pb-2.5">
          <span className="text-[16px] font-bold text-neutral-900">
            {fmtYmd(ymd(y, m, 1), { month: "long", ...(y !== ty ? { year: "numeric" } : {}) })}
          </span>
          <span className="flex gap-1">
            <button type="button" aria-label="Previous month" onClick={() => shift(-1)} className="h-8 w-8 rounded-full text-neutral-600 hover:bg-neutral-100">
              <ChevronLeft className="mx-auto h-[18px] w-[18px]" />
            </button>
            <button type="button" aria-label="Next month" onClick={() => shift(1)} className="h-8 w-8 rounded-full text-neutral-600 hover:bg-neutral-100">
              <ChevronRight className="mx-auto h-[18px] w-[18px]" />
            </button>
          </span>
        </div>
        <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-bold text-neutral-400">
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((day, i) => {
            if (!day) return <span key={i} className="h-[52px]" />;
            const col = i % 7;
            const past = day < today;
            const isToday = day === today;
            const isSel = day === selected;
            const list = byDay.get(day) ?? [];
            const tb = tripOn.get(day);
            const first = tb && (tb.index === 0 || col === 0);
            const last = tb && (tb.index === tb.trip.days.length - 1 || col === 6);
            return (
              <button
                key={day}
                type="button"
                onClick={() => setSelected(day)}
                aria-pressed={isSel}
                aria-label={`${fmtYmd(day, { weekday: "long", month: "long", day: "numeric" })}${list.length || tb ? ", has plans" : ""}`}
                className={`flex h-[52px] flex-col items-stretch gap-[3px] ${past && !isSel ? "opacity-55" : ""}`}
              >
                <span
                  className={`mx-auto flex h-8 w-8 items-center justify-center rounded-full text-[15px] ${
                    isToday
                      ? "bg-neutral-900 font-bold text-white"
                      : isSel
                        ? "font-bold text-neutral-900 ring-[1.5px] ring-neutral-900"
                        : "font-medium text-neutral-900"
                  }`}
                >
                  {Number(day.slice(8))}
                </span>
                {tb ? (
                  <span
                    className={`block h-[5px] bg-teal-700/80 ${first ? "ml-1.5 rounded-l" : ""} ${last ? "mr-1.5 rounded-r" : ""}`}
                    aria-hidden
                  />
                ) : (
                  <span className="flex h-[5px] justify-center gap-[3px]" aria-hidden>
                    {list.slice(0, 3).map((it) => (
                      <span
                        key={it.key}
                        className={`h-[5px] w-[5px] rounded-full ${it.maybe ? "border-[1.2px] border-fuchsia-700" : "bg-fuchsia-700"}`}
                      />
                    ))}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-3.5 px-1.5 text-[12px] text-neutral-500">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-700" />
          Plan
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full border-[1.2px] border-fuchsia-700" />
          Maybe
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1 w-3.5 rounded bg-teal-700/80" />
          Trip
        </span>
      </div>

      <h2 className="mb-1.5 mt-5 px-1 text-[15px] font-bold text-neutral-900">
        {selected === today ? "Today" : fmtYmd(selected, { weekday: "short", month: "short", day: "numeric" })}
      </h2>
      {!bar && items.length === 0 ? (
        <p className="px-1 text-[14px] text-neutral-400">Nothing planned.</p>
      ) : (
        <div className="overflow-hidden rounded-[18px] bg-white shadow-[0_8px_24px_rgba(80,50,35,0.07)]">
          {bar && (
            <Link href={`/event/${bar.trip.eventId}`} className="flex gap-3 px-3.5 py-3">
              <span className="w-1 shrink-0 rounded bg-teal-700" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-neutral-900">
                  {bar.trip.title} · Day {bar.index + 1} of {bar.trip.days.length}
                </span>
                <span className="block truncate text-[13px] text-neutral-500">
                  {[
                    bar.trip.days[bar.index].items.length
                      ? `${bar.trip.days[bar.index].items.length} ${bar.trip.days[bar.index].items.length === 1 ? "thing" : "things"} planned`
                      : "Free day",
                    bar.trip.days[bar.index].stay && `Night at ${bar.trip.days[bar.index].stay}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
            </Link>
          )}
          {items.map((it) => {
            const body = (
              <>
                <span className={`w-1 shrink-0 rounded ${it.maybe ? "bg-fuchsia-700/40" : "bg-fuchsia-700"}`} />
                <span className="w-[62px] shrink-0 text-[13px] font-bold text-fuchsia-800">{it.time || "All day"}</span>
                <span className={`min-w-0 flex-1 truncate text-[15px] font-semibold text-neutral-900 ${it.maybe ? "opacity-75" : ""}`}>
                  {it.title}
                  {it.maybe && <span className="ml-1.5 text-[12px] font-semibold text-fuchsia-800">maybe</span>}
                </span>
              </>
            );
            const cls = "flex items-center gap-3 border-t border-neutral-100 px-3.5 py-3 first:border-t-0";
            return it.href ? (
              <Link key={it.key} href={it.href} className={cls}>
                {body}
              </Link>
            ) : (
              <div key={it.key} className={cls}>
                {body}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
