"use client";

import { Bus, Car, CarTaxiFront, Plane, Route, Ship, TrainFront, type LucideIcon } from "lucide-react";
import { Avatar } from "@/components/open/OpenPostItem";
import { addDays, dayLabel } from "@/lib/itinerary";
import type { Mode, Person } from "@/lib/trip";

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

/** A day picker: "Day 1 · Fri, Jan 1". */
export function DaySelect({
  start,
  days,
  value,
  onChange,
  min = 0,
  label,
}: {
  start: string;
  days: number;
  value: number;
  onChange: (d: number) => void;
  min?: number;
  label: string;
}) {
  return (
    <label className="block border-b border-neutral-100 py-2">
      <span className="block text-[12px] font-bold text-neutral-500">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full bg-transparent text-[16px] text-neutral-900 outline-none"
      >
        {Array.from({ length: days }, (_, d) => d)
          .filter((d) => d >= min)
          .map((d) => (
            <option key={d} value={d}>
              Day {d + 1} · {dayOf(start, d)}
            </option>
          ))}
      </select>
    </label>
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
