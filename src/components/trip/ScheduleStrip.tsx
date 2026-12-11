// A day's (or a few days') schedule under an itinerary heading. Server-safe: no client hooks.
import Link from "next/link";
import { BedDouble, Bus, Car, CarTaxiFront, Plane, Route, Ship, Ticket, TrainFront, type LucideIcon } from "lucide-react";
import { addDays } from "@/lib/itinerary";
import { shortTime, type Mode, type SchedDay } from "@/lib/trip";

const ICON: Record<Mode, LucideIcon> = { flight: Plane, bus: Bus, ferry: Ship, train: TrainFront, car: Car, taxi: CarTaxiFront, other: Route };

const fmt = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" })
    .format(new Date(Date.UTC(y, m - 1, d, 12)))
    .toUpperCase();
};

export interface StripData {
  sched: SchedDay[];
  start: string;
  /** Where "Schedule ›" goes. */
  href: string;
}

export function ScheduleStrip({ data, from, to }: { data: StripData; from: number; to: number }) {
  const days = data.sched.slice(from, to + 1);
  // One row per item; a plan that spans these days shows once ("1–3 of 3").
  const rows: { key: string; time: string; title: string; Icon: LucideIcon }[] = [];
  const seenPlan = new Map<string, number>();
  days.forEach((d) =>
    d.items.forEach((it) => {
      if (it.kind === "plan" && seenPlan.has(it.id)) {
        const r = rows[seenPlan.get(it.id)!];
        const last = it.sub.match(/^(\d+) of (\d+)$/);
        if (last) r.title = r.title.replace(/ · (\d+)(?:–\d+)? of (\d+)$/, ` · $1–${last[1]} of $2`);
        return;
      }
      const label = it.time ? shortTime(it.time) : "";
      if (it.kind === "plan") seenPlan.set(it.id, rows.length);
      rows.push({
        key: it.key,
        time: label,
        title: it.sub && it.kind === "plan" ? `${it.title} · ${it.sub}` : it.sub ? `${it.title} · ${it.sub}` : it.title,
        Icon: it.kind === "leg" && it.mode ? ICON[it.mode] : Ticket,
      });
    }),
  );
  const stays = [...new Set(days.map((d) => d.stay?.name).filter((x): x is string => !!x))];
  if (!rows.length && !stays.length) return null;
  const label = from === to ? fmt(addDays(data.start, from)) : `${fmt(addDays(data.start, from))} – ${fmt(addDays(data.start, to))}`;

  return (
    <div className="not-prose mt-2.5 rounded-xl bg-[#F6EFE8] px-3 py-2 text-[13px] leading-snug">
      <div className="mb-1 flex items-center justify-between text-[11px] font-extrabold tracking-[0.04em] text-neutral-500">
        <span>{label}</span>
        <Link href={data.href} className="text-fuchsia-700 no-underline">
          Schedule ›
        </Link>
      </div>
      {rows.map((r) => (
        <div key={r.key} className="flex items-center gap-2 py-0.5">
          <span className="w-[54px] shrink-0 font-bold text-fuchsia-800">{r.time}</span>
          <r.Icon className="h-3.5 w-3.5 shrink-0 text-fuchsia-800" strokeWidth={2} />
          <span className="min-w-0 flex-1 truncate text-neutral-900">{r.title}</span>
        </div>
      ))}
      {stays.map((s) => (
        <div key={s} className="flex items-center gap-2 py-0.5">
          <span className="w-[54px] shrink-0 font-bold text-neutral-500">Stay</span>
          <BedDouble className="h-3.5 w-3.5 shrink-0 text-neutral-500" strokeWidth={2} />
          <span className="min-w-0 flex-1 truncate text-neutral-900">{s}</span>
        </div>
      ))}
    </div>
  );
}
