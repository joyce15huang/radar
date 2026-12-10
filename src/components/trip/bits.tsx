"use client";

import { useEffect, useState } from "react";
import { Bus, CalendarDays, Car, ChevronLeft, ChevronRight, CarTaxiFront, Plane, Route, Ship, TrainFront, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/open/OpenPostItem";
import { addDays, dayLabel } from "@/lib/itinerary";
import { parseClock, shortTime, type Mode, type Person } from "@/lib/trip";

export const MODE_ICON: Record<Mode, LucideIcon> = {
  flight: Plane,
  bus: Bus,
  ferry: Ship,
  train: TrainFront,
  car: Car,
  taxi: CarTaxiFront,
  other: Route,
};

export const CARD = "rounded-[18px] bg-white shadow-[0_8px_24px_rgba(80,50,35,0.07)]";

/** "Fri, Jan 1" for day index d. */
export const dayOf = (start: string, d: number) => dayLabel(addDays(start, d));

export function Faces({ people, size = 22 }: { people: Person[]; size?: number }) {
  if (!people.length) return null;
  const shown = people.slice(0, 4);
  return (
    <span className="flex items-center" title={people.map((p) => p.name).join(", ")}>
      {shown.map((p, i) => (
        <span key={p.id} className={`rounded-full ring-2 ring-white ${i ? "-ml-1.5" : ""}`}>
          <Avatar id={p.id} name={p.name.replace(/^@/, "")} size={size} />
        </span>
      ))}
      {people.length > shown.length && <span className="ml-1 text-[12px] font-semibold text-neutral-500">+{people.length - shown.length}</span>}
    </span>
  );
}

export function SectionTitle({ icon: Icon, children }: { icon?: LucideIcon; children: React.ReactNode }) {
  return (
    <h3 className="mb-2 flex items-center gap-1.5 px-0.5 text-[13px] font-bold text-neutral-500">
      {Icon && <Icon className="h-4 w-4" strokeWidth={2} />}
      {children}
    </h3>
  );
}

const ymdParts = (ymd: string) => ymd.split("-").map(Number) as [number, number, number];
const dayDiff = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const pad = (n: number) => String(n).padStart(2, "0");

/** A day of the trip, picked on a small calendar. Days outside the trip (or before `min`) are greyed out. */
export function DaySelect({
  start,
  days,
  value,
  onChange,
  min = 0,
  label,
  align = "left",
}: {
  start: string;
  days: number;
  value: number;
  onChange: (d: number) => void;
  min?: number;
  label: string;
  /** Which edge the calendar lines up with (use "right" for a picker in a right-hand column). */
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const chosen = addDays(start, value);
  const [y0, m0] = ymdParts(chosen);
  const [month, setMonth] = useState<[number, number]>([y0, m0]);
  const [sy, sm] = ymdParts(start);
  const [ey, em] = ymdParts(addDays(start, days - 1));
  const canPrev = month[0] * 12 + month[1] > sy * 12 + sm;
  const canNext = month[0] * 12 + month[1] < ey * 12 + em;
  const shift = (k: number) => {
    const t = month[0] * 12 + (month[1] - 1) + k;
    setMonth([Math.floor(t / 12), (t % 12) + 1]);
  };

  const first = new Date(Date.UTC(month[0], month[1] - 1, 1));
  const lead = first.getUTCDay();
  const inMonth = new Date(Date.UTC(month[0], month[1], 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: inMonth }, (_, i) => i + 1)];

  return (
    <div className="relative border-b border-neutral-100 py-2">
      <span className="block text-[12px] font-bold text-neutral-500">{label}</span>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setMonth([y0, m0]);
          setOpen((o) => !o);
        }}
        className="flex w-full items-center gap-2 text-left text-[16px] text-neutral-900"
      >
        <CalendarDays className="h-[18px] w-[18px] shrink-0 text-neutral-500" strokeWidth={1.9} />
        <span className="truncate">{dayOf(start, value)}</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} aria-hidden />
          <div role="dialog" aria-label={label} className={`absolute ${align === "right" ? "right-0" : "left-0"} top-full z-40 mt-1 w-[272px] rounded-2xl bg-white p-3 shadow-[0_12px_32px_rgba(80,50,35,0.18)] ring-1 ring-black/5`}>
            <div className="mb-2 flex items-center justify-between">
              <button type="button" aria-label="Previous month" disabled={!canPrev} onClick={() => shift(-1)} className="h-8 w-8 rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-25">
                <ChevronLeft className="mx-auto h-4 w-4" />
              </button>
              <span className="text-[14px] font-bold text-neutral-900">
                {new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" }).format(first)}
              </span>
              <button type="button" aria-label="Next month" disabled={!canNext} onClick={() => shift(1)} className="h-8 w-8 rounded-full text-neutral-700 hover:bg-neutral-100 disabled:opacity-25">
                <ChevronRight className="mx-auto h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-7 text-center text-[11px] font-bold text-neutral-400">
              {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                <span key={i} className="py-1">
                  {d}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-0.5 text-center">
              {cells.map((d, i) => {
                if (d === null) return <span key={i} />;
                const ymd = `${month[0]}-${pad(month[1])}-${pad(d)}`;
                const idx = dayDiff(start, ymd);
                const ok = idx >= min && idx < days;
                const sel = idx === value;
                const inTrip = idx >= 0 && idx < days;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={!ok}
                    aria-pressed={sel}
                    aria-label={`Day ${idx + 1}, ${dayLabel(ymd)}`}
                    onClick={() => {
                      onChange(idx);
                      setOpen(false);
                    }}
                    className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full text-[14px] ${
                      sel
                        ? "bg-neutral-900 font-bold text-white"
                        : ok
                          ? "font-semibold text-neutral-900 hover:bg-[#F6EFE8]"
                          : inTrip
                            ? "text-neutral-300"
                            : "text-neutral-300"
                    } ${inTrip && !sel ? "bg-[#FBF3EC]" : ""}`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-center text-[12px] text-neutral-400">Day {value + 1} of {days}</p>
          </div>
        </>
      )}
    </div>
  );
}

export function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="block border-b border-neutral-100 py-2">
      <span className="block text-[12px] font-bold text-neutral-500">{label}</span>
      <input
        type={type}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-transparent text-[16px] text-neutral-900 outline-none placeholder:text-neutral-300"
      />
    </label>
  );
}

/** Type a time the way you'd write it: "5:08p", "8:45 am", "17:08". Shows as "5:08p". */
export function TimeField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (hhmm: string) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState(shortTime(value || null));
  const [bad, setBad] = useState(false);
  // Cleared from outside (e.g. a Morning/Afternoon chip was picked): empty the box too.
  useEffect(() => {
    if (!value) setText((t) => (parseClock(t) ? "" : t));
  }, [value]);
  return (
    <label className="block border-b border-neutral-100 py-2">
      <span className="block text-[12px] font-bold text-neutral-500">{label}</span>
      <input
        type="text"
        inputMode="text"
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          const t = parseClock(v);
          setBad(false);
          onChange(t ?? "");
        }}
        onBlur={() => {
          const t = parseClock(text);
          if (t) setText(shortTime(t));
          setBad(!!text.trim() && !t);
        }}
        className={`w-full bg-transparent text-[16px] outline-none placeholder:text-neutral-300 ${bad ? "text-rose-700" : "text-neutral-900"}`}
      />
      {bad && <span className="block text-[12px] text-rose-700">Try 5:08p or 17:08</span>}
    </label>
  );
}
