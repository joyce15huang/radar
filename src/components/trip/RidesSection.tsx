"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Plane, X } from "lucide-react";
import { legTitle, MODE_LABEL, MODES, shortTime, type Leg, type Mode } from "@/lib/trip";
import { addLeg, removeTripItem, setRideConf, toggleRide, updateLeg } from "@/app/trip-actions";
import { CARD, DaySelect, dayOf, Faces, Field, MODE_ICON, SectionTitle, TimeField } from "./bits";

/** Getting around: everyone adds their own flight or ride, or +1s one already here. */
export function RidesSection({
  eventId,
  start,
  days,
  legs,
  me,
  isHost,
  readOnly = false,
  editId = null,
}: {
  eventId: string;
  start: string;
  days: number;
  legs: Leg[];
  me: string;
  isHost: boolean;
  /** View mode: no adding, editing or removing (joining with +1 and your conf # still work). */
  readOnly?: boolean;
  /** Opened from the schedule: this ride's editor starts open and scrolls into view. */
  editId?: string | null;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(() => {
    const it = legs.find((x) => x.id === editId);
    return it && (it.by === me || isHost) ? it.id : null;
  });
  useEffect(() => {
    if (editId) document.getElementById(`booking-${editId}`)?.scrollIntoView({ block: "center" });
  }, [editId]);

  if (readOnly && legs.length === 0) return null;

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
          const canRemove = !readOnly && (l.by === me || isHost);
          if (editing === l.id)
            return (
              <div key={l.id} id={`booking-${l.id}`} className="border-b border-neutral-100">
                <LegForm
                  eventId={eventId}
                  start={start}
                  days={days}
                  initial={l}
                  onDone={() => {
                    setEditing(null);
                    router.refresh();
                  }}
                />
              </div>
            );
          return (
            <div key={l.id} id={`booking-${l.id}`} className="border-b border-neutral-100">
            <div className="flex items-center gap-3 px-3.5 py-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#F6EFE8]">
                <Icon className="h-[18px] w-[18px] text-neutral-600" strokeWidth={1.9} />
              </span>
              <button
                type="button"
                disabled={!canRemove}
                onClick={() => setEditing(l.id)}
                aria-label={canRemove ? `Edit ${legTitle(l)}` : undefined}
                className="min-w-0 flex-1 text-left disabled:cursor-default"
              >
                <span className="block truncate text-[15px] font-semibold text-neutral-900">{legTitle(l)}</span>
                <span className="block truncate text-[13px] text-neutral-500">
                  {[dayOf(start, l.day), [shortTime(l.time), shortTime(l.arrive)].filter(Boolean).join(" → ")].filter(Boolean).join(" · ")}
                </span>
              </button>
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
            {onIt && <ConfLine eventId={eventId} legId={l.id} conf={l.myConf} />}
            </div>
          );
        })}
        {readOnly ? null : adding ? (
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
    </section>
  );
}

function LegForm({
  eventId,
  start,
  days,
  onDone,
  initial,
}: {
  eventId: string;
  start: string;
  days: number;
  onDone: () => void;
  initial?: Leg;
}) {
  const [mode, setMode] = useState<Mode>(initial?.mode ?? "flight");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [from, setFrom] = useState(initial?.from ?? "");
  const [to, setTo] = useState(initial?.to ?? "");
  const [day, setDay] = useState(initial?.day ?? 0);
  const [time, setTime] = useState(initial?.time ?? "");
  const [arrive, setArrive] = useState(initial?.arrive ?? "");
  const [conf, setConf] = useState(initial?.myConf ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const fields = { eventId, mode, title, from, to, day, time: time || null, arrive: arrive || null };
    let res;
    if (initial) {
      res = await updateLeg({ ...fields, id: initial.id });
      if (res.ok && conf.trim() !== (initial.myConf ?? "")) await setRideConf(eventId, initial.id, conf);
    } else res = await addLeg({ ...fields, conf });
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
        autoFocus
      />
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" value={from} onChange={setFrom} />
        <Field label="To" value={to} onChange={setTo} />
      </div>
      <DaySelect start={start} days={days} value={day} onChange={setDay} label="Day" />
      <div className="grid grid-cols-2 gap-3">
        <TimeField label="Departs" value={time} onChange={setTime} />
        <TimeField label="Arrives" value={arrive} onChange={setArrive} />
      </div>
      <Field label="Confirmation #" value={conf} onChange={setConf} />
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
          {initial ? "Save" : "Add"}
        </button>
      </div>
    </div>
  );
}

/** Your own confirmation number for a ride you're on: shown with Copy, or a quick way to add one. */
function ConfLine({ eventId, legId, conf }: { eventId: string; legId: string; conf: string | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(conf ?? "");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  async function save() {
    setSaving(true);
    await setRideConf(eventId, legId, value);
    setSaving(false);
    setEditing(false);
    router.refresh();
  }

  if (editing)
    return (
      <div className="flex items-center gap-2 px-3.5 pb-2.5 pl-[58px]">
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setEditing(false);
          }}
          maxLength={40}
          aria-label="Your confirmation number"
          className="min-w-0 flex-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-[14px] text-neutral-900 outline-none focus:border-neutral-400"
        />
        <button type="button" onClick={save} disabled={saving} className="flex h-8 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 text-[13px] font-bold text-white disabled:opacity-60">
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save
        </button>
      </div>
    );

  return (
    <div className="flex items-center gap-2 px-3.5 pb-2.5 pl-[58px] text-[13px]">
      {conf ? (
        <>
          <span className="text-neutral-500">Your conf</span>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(conf);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {}
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-neutral-200 bg-white px-2 py-0.5 font-bold tracking-wide text-neutral-900"
            aria-label={`Copy ${conf}`}
          >
            {conf}
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5 text-neutral-400" />}
          </button>
          <button type="button" onClick={() => setEditing(true)} className="text-neutral-400 hover:text-neutral-700">
            Edit
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setEditing(true)} className="font-semibold text-fuchsia-800">
          + Add your confirmation #
        </button>
      )}
    </div>
  );
}
