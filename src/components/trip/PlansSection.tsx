"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Ticket, X } from "lucide-react";
import { SLOTS, timeLabel } from "@/lib/itinerary";
import type { PlanItem } from "@/lib/trip";
import { addPlan, removeTripItem } from "@/app/trip-actions";
import { CARD, DaySelect, dayOf, Field, SectionTitle } from "./bits";

export function PlansSection({ eventId, start, days, plans }: { eventId: string; start: string; days: number; plans: PlanItem[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  return (
    <section>
      <SectionTitle icon={Ticket}>Plans &amp; tours</SectionTitle>
      <div className={`${CARD} overflow-hidden`}>
        {plans.map((p) => (
          <div key={p.id} className="flex items-center gap-3 border-b border-neutral-100 px-3.5 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#F6EFE8]">
              <Ticket className="h-[18px] w-[18px] text-neutral-600" strokeWidth={1.9} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold text-neutral-900">{p.title}</span>
              <span className="block truncate text-[13px] text-neutral-500">
                {[p.endDay > p.day ? `${dayOf(start, p.day)} – ${dayOf(start, p.endDay)}` : dayOf(start, p.day), timeLabel(p.time)]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            {busy === p.id ? (
              <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />
            ) : (
              <button
                type="button"
                aria-label="Remove"
                onClick={async () => {
                  setBusy(p.id);
                  await removeTripItem(eventId, p.id);
                  setBusy(null);
                  router.refresh();
                }}
                className="-mr-1 h-7 w-7 rounded-full text-neutral-400 hover:bg-neutral-100"
              >
                <X className="mx-auto h-4 w-4" />
              </button>
            )}
          </div>
        ))}
        {adding ? (
          <PlanForm
            eventId={eventId}
            start={start}
            days={days}
            onDone={() => {
              setAdding(false);
              router.refresh();
            }}
          />
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="block w-full px-3.5 py-3 text-left text-[14px] font-bold text-fuchsia-800">
            + Add a tour or plan
          </button>
        )}
      </div>
    </section>
  );
}

function PlanForm({ eventId, start, days, onDone }: { eventId: string; start: string; days: number; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(0);
  const [endDay, setEndDay] = useState(0);
  const [time, setTime] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const res = await addPlan({ eventId, title, day, endDay: Math.max(day, endDay), time: time || null });
    setSaving(false);
    if (!res.ok) return setError(res.error ?? "Couldn't add it.");
    onDone();
  }

  const isClock = /^\d\d:\d\d$/.test(time);
  return (
    <div className="px-3.5 pb-3 pt-1">
      <Field label="What" value={title} onChange={setTitle} placeholder="Diving course" autoFocus />
      <div className="grid grid-cols-2 gap-3">
        <DaySelect
          start={start}
          days={days}
          value={day}
          onChange={(d) => {
            setDay(d);
            if (endDay < d) setEndDay(d);
          }}
          label="Day"
        />
        <DaySelect start={start} days={days} value={Math.max(day, endDay)} onChange={setEndDay} min={day} label="Until" />
      </div>
      <div className="flex flex-wrap items-center gap-1.5 py-2.5">
        {SLOTS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setTime(time === s ? "" : s)}
            className={`h-8 rounded-full px-3 text-[13px] font-semibold ${
              time === s ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-900"
            }`}
          >
            {timeLabel(s)}
          </button>
        ))}
        <input
          type="time"
          aria-label="Exact time"
          value={isClock ? time : ""}
          onChange={(e) => setTime(e.target.value)}
          className={`h-8 rounded-full px-3 text-[13px] font-semibold outline-none ${
            isClock ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-900"
          }`}
        />
      </div>
      {error && <p className="text-[13px] font-medium text-rose-700">{error}</p>}
      <div className="mt-1 flex items-center justify-end gap-4">
        <button type="button" onClick={onDone} className="text-[15px] text-neutral-500">
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="flex h-10 items-center gap-2 rounded-xl bg-neutral-900 px-5 text-[15px] font-bold text-white disabled:opacity-60"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Add
        </button>
      </div>
    </div>
  );
}
