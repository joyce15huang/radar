"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plane, X } from "lucide-react";
import { legTitle, MODE_LABEL, MODES, shortTime, type Leg, type Mode } from "@/lib/trip";
import { addLeg, removeTripItem, toggleRide } from "@/app/trip-actions";
import { CARD, DaySelect, dayOf, Faces, Field, MODE_ICON, SectionTitle, TimeField } from "./bits";

/** Getting around: everyone adds their own flight or ride, or +1s one already here. */
export function RidesSection({
  eventId,
  start,
  days,
  legs,
  me,
  isHost,
}: {
  eventId: string;
  start: string;
  days: number;
  legs: Leg[];
  me: string;
  isHost: boolean;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(id: string, fn: () => Promise<{ ok: boolean }>) {
    setBusy(id);
    await fn();
    setBusy(null);
    router.refresh();
  }

  return (
    <section>
      <SectionTitle icon={Plane}>Getting around</SectionTitle>
      <div className={CARD}>
        {legs.map((l) => {
          const Icon = MODE_ICON[l.mode];
          const onIt = l.riders.some((r) => r.id === me);
          const canRemove = l.by === me || isHost;
          return (
            <div key={l.id} className="flex items-center gap-3 border-b border-neutral-100 px-3.5 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#F6EFE8]">
                <Icon className="h-[18px] w-[18px] text-neutral-600" strokeWidth={1.9} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-neutral-900">{legTitle(l)}</span>
                <span className="block truncate text-[13px] text-neutral-500">
                  {[dayOf(start, l.day), [shortTime(l.time), shortTime(l.arrive)].filter(Boolean).join(" → ")].filter(Boolean).join(" · ")}
                </span>
              </span>
              <Faces people={l.riders} />
              {busy === l.id ? (
                <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />
              ) : (
                <>
                  {!(onIt && l.by === me) && (
                    <button
                      type="button"
                      onClick={() => run(l.id, () => toggleRide(eventId, l.id))}
                      className={`h-7 rounded-full px-2.5 text-[12px] font-bold ${
                        onIt ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-900"
                      }`}
                    >
                      {onIt ? "On it" : "+1"}
                    </button>
                  )}
                  {canRemove && (
                    <button
                      type="button"
                      aria-label="Remove"
                      onClick={() => run(l.id, () => removeTripItem(eventId, l.id))}
                      className="-mr-1 h-7 w-7 rounded-full text-neutral-400 hover:bg-neutral-100"
                    >
                      <X className="mx-auto h-4 w-4" />
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
        {adding ? (
          <LegForm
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
            + Add how you&rsquo;re getting there
          </button>
        )}
      </div>
      <p className="mt-1.5 px-0.5 text-[13px] leading-snug text-neutral-500">
        Everyone on the trip can add their own flight or ride, or tap +1 to join one that&rsquo;s here.
      </p>
    </section>
  );
}

function LegForm({ eventId, start, days, onDone }: { eventId: string; start: string; days: number; onDone: () => void }) {
  const [mode, setMode] = useState<Mode>("flight");
  const [title, setTitle] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [day, setDay] = useState(0);
  const [time, setTime] = useState("");
  const [arrive, setArrive] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const res = await addLeg({ eventId, mode, title, from, to, day, time: time || null, arrive: arrive || null });
    setSaving(false);
    if (!res.ok) return setError(res.error ?? "Couldn't add it.");
    onDone();
  }

  return (
    <div className="px-3.5 pb-3 pt-3">
      <div className="flex flex-wrap gap-1.5">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={`h-8 rounded-full px-3 text-[13px] font-semibold ${
              mode === m ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-900"
            }`}
          >
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>
      <Field
        label={mode === "flight" ? "Flight number" : "Name (optional)"}
        value={title}
        onChange={setTitle}
        placeholder={mode === "flight" ? "UA 1234" : mode === "bus" ? "ADO" : ""}
        autoFocus
      />
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" value={from} onChange={setFrom} placeholder={mode === "flight" ? "SFO" : ""} />
        <Field label="To" value={to} onChange={setTo} placeholder={mode === "flight" ? "CUN" : ""} />
      </div>
      <DaySelect start={start} days={days} value={day} onChange={setDay} label="Day" />
      <div className="grid grid-cols-2 gap-3">
        <TimeField label="Departs" value={time} onChange={setTime} placeholder="8:45a" />
        <TimeField label="Arrives" value={arrive} onChange={setArrive} placeholder="5:08p" />
      </div>
      {error && <p className="mt-2 text-[13px] font-medium text-rose-700">{error}</p>}
      <div className="mt-3 flex items-center justify-end gap-4">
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
      <p className="mt-2 text-[12px] text-neutral-400">On {dayOf(start, day)}. You&rsquo;ll be on it; others can +1.</p>
    </div>
  );
}
