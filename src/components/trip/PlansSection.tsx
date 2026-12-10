"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip, Ticket, X } from "lucide-react";
import { SLOTS } from "@/lib/itinerary";
import { shortTime, type PlanItem } from "@/lib/trip";
import { addPlan, removeTripItem, updatePlan } from "@/app/trip-actions";
import { ExtrasFields, type ExtrasValue } from "./Extras";
import { LinkText } from "@/components/LinkText";
import { publicImageUrl } from "@/lib/storage";
import { Lightbox } from "./StaysGrid";
import { CARD, DaySelect, dayOf, Field, SectionTitle, TimeField } from "./bits";

export function PlansSection({
  eventId,
  start,
  days,
  plans,
  readOnly = false,
}: {
  eventId: string;
  start: string;
  days: number;
  plans: PlanItem[];
  /** View mode: the full notes, links and screenshots; no editing. */
  readOnly?: boolean;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  if (readOnly) {
    if (!plans.length) return null;
    return (
      <section>
        <SectionTitle icon={Ticket}>Plans &amp; tours</SectionTitle>
        <div className={CARD}>
          {plans.map((p) => (
            <PlanView key={p.id} plan={p} when={[p.endDay > p.day ? `${dayOf(start, p.day)} – ${dayOf(start, p.endDay)}` : dayOf(start, p.day), shortTime(p.time)].filter(Boolean).join(" · ")} />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section>
      <SectionTitle icon={Ticket}>Plans &amp; tours</SectionTitle>
      <div className={CARD}>
        {plans.map((p) =>
          editing === p.id ? (
            <div key={p.id} className="border-b border-neutral-100">
              <PlanForm
                eventId={eventId}
                start={start}
                days={days}
                initial={p}
                onDone={() => {
                  setEditing(null);
                  router.refresh();
                }}
              />
            </div>
          ) : (
          <div key={p.id} className="flex items-center gap-3 border-b border-neutral-100 px-3.5 py-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#F6EFE8]">
              <Ticket className="h-[18px] w-[18px] text-neutral-600" strokeWidth={1.9} />
            </span>
            <button type="button" onClick={() => setEditing(p.id)} aria-label={`Edit ${p.title}`} className="min-w-0 flex-1 text-left">
              <span className="block truncate text-[15px] font-semibold text-neutral-900">{p.title}</span>
              <span className="block truncate text-[13px] text-neutral-500">
                {[p.endDay > p.day ? `${dayOf(start, p.day)} – ${dayOf(start, p.endDay)}` : dayOf(start, p.day), shortTime(p.time)]
                  .filter(Boolean)
                  .join(" · ")}
                {p.links.length + p.photos.length > 0 && (
                  <span className="ml-1.5 inline-flex items-center gap-0.5 align-[-2px]">
                    <Paperclip className="h-3 w-3" />
                    {p.links.length + p.photos.length}
                  </span>
                )}
              </span>
              {p.note && <span className="block truncate text-[13px] text-neutral-500">{p.note.split("\n")[0]}</span>}
            </button>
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
          ),
        )}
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

function PlanForm({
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
  initial?: PlanItem;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [day, setDay] = useState(initial?.day ?? 0);
  const [endDay, setEndDay] = useState(initial?.endDay ?? 0);
  const [time, setTime] = useState<string>(initial?.time ?? "");
  const [extras, setExtras] = useState<ExtrasValue>({ note: initial?.note ?? "", links: initial?.links ?? [], photos: initial?.photos ?? [] });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    const fields = { eventId, title, day, endDay: Math.max(day, endDay), time: time || null, order: initial?.order ?? null, note: extras.note.trim() || null, links: extras.links, photos: extras.photos };
    const res = initial ? await updatePlan({ ...fields, id: initial.id }) : await addPlan(fields);
    setSaving(false);
    if (!res.ok) return setError(res.error ?? "Couldn't add it.");
    onDone();
  }

  const isClock = /^\d\d:\d\d$/.test(time);
  return (
    <div className="px-3.5 pb-3 pt-1">
      <Field label="What" value={title} onChange={setTitle} autoFocus />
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
        <DaySelect start={start} days={days} value={Math.max(day, endDay)} onChange={setEndDay} min={day} label="Until" align="right" />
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
            {shortTime(s)}
          </button>
        ))}
        <span className="w-28">
          <TimeField label="Or a time" value={isClock ? time : ""} onChange={(t) => setTime(t)} />
        </span>
      </div>
      <ExtrasFields value={extras} onChange={setExtras} onBusy={setUploading} />
      {error && <p className="text-[13px] font-medium text-rose-700">{error}</p>}
      <div className="mt-1 flex items-center justify-end gap-4">
        <button type="button" onClick={onDone} className="text-[15px] text-neutral-500">
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving || uploading}
          className="flex h-10 items-center gap-2 rounded-xl bg-neutral-900 px-5 text-[15px] font-bold text-white disabled:opacity-60"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {initial ? "Save" : "Add"}
        </button>
      </div>
    </div>
  );
}

function PlanView({ plan, when }: { plan: PlanItem; when: string }) {
  const [shot, setShot] = useState<number | null>(null);
  const photos = plan.photos.map((p) => publicImageUrl(p)).filter((u): u is string => !!u);
  const host = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return u;
    }
  };
  return (
    <div className="flex gap-3 border-b border-neutral-100 px-3.5 py-3 last:border-b-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#F6EFE8]">
        <Ticket className="h-[18px] w-[18px] text-neutral-600" strokeWidth={1.9} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold text-neutral-900">{plan.title}</p>
        <p className="text-[13px] text-neutral-500">{when}</p>
        {plan.note && (
          <p className="mt-1.5 whitespace-pre-wrap text-[14px] leading-snug text-neutral-700">
            <LinkText text={plan.note} />
          </p>
        )}
        {plan.links.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
            {plan.links.map((l) => (
              <a key={l} href={l} target="_blank" rel="noopener noreferrer nofollow" className="text-[13px] font-semibold text-fuchsia-800 underline decoration-fuchsia-300 underline-offset-2">
                {host(l)}
              </a>
            ))}
          </div>
        )}
        {photos.length > 0 && (
          <div className="mt-2 flex gap-1.5">
            {photos.map((u, i) => (
              <button key={u} type="button" onClick={() => setShot(i)} aria-label={`Open screenshot ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt="" className="h-16 w-12 rounded-lg object-cover object-top ring-1 ring-[#EBDCCD]" />
              </button>
            ))}
          </div>
        )}
      </div>
      {shot !== null && <Lightbox urls={photos} index={shot} onIndex={setShot} onClose={() => setShot(null)} />}
    </div>
  );
}
