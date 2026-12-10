"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { clientTimeZone, localFromIso } from "@/lib/localDateTime";
import { addDays, tripLabel } from "@/lib/itinerary";
import { createTrip } from "@/app/trip-actions";

const dayCount = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000) + 1;

/** The Itinerary side of New plan: a name and the dates. Stays, rides, plans and the write-up go on its page. */
export function TripComposer() {
  const router = useRouter();
  const tz = clientTimeZone();
  const today = useMemo(() => localFromIso(new Date().toISOString(), tz)?.date ?? new Date().toISOString().slice(0, 10), [tz]);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDays(today, 2));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const days = start && end ? dayCount(start, end) : 0;

  async function submit() {
    if (sending) return;
    if (!title.trim()) return setError("Give the trip a name.");
    if (days < 1) return setError("The trip ends before it starts.");
    setError(null);
    setSending(true);
    const res = await createTrip({ title: title.trim(), start, end, tz });
    setSending(false);
    if (!res.ok || !res.eventId) return setError(res.error ?? "Couldn't create the trip.");
    router.push(`/event/${res.eventId}`);
  }

  return (
    <>
      <div className="flex flex-1 flex-col gap-6 pb-44 pt-1.5">
        <label className="block">
          <span className="text-[13px] font-medium text-neutral-500">Name the trip</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Cozumel + Cancún"
            maxLength={120}
            autoFocus
            className="mt-1 w-full bg-transparent text-[30px] font-bold leading-tight tracking-tight text-neutral-900 outline-none placeholder:text-neutral-300"
          />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="rounded-2xl bg-white px-4 py-2.5 shadow-[0_8px_24px_rgba(80,50,35,0.06)]">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-neutral-500">From</span>
            <input
              type="date"
              value={start}
              min={today}
              onChange={(e) => {
                const v = e.target.value;
                setStart(v);
                if (v && end && v > end) setEnd(v);
              }}
              className="w-full bg-transparent text-[15px] font-semibold text-neutral-900 outline-none"
            />
          </label>
          <label className="rounded-2xl bg-white px-4 py-2.5 shadow-[0_8px_24px_rgba(80,50,35,0.06)]">
            <span className="block text-[11px] font-bold uppercase tracking-wide text-neutral-500">To</span>
            <input
              type="date"
              value={end}
              min={start || today}
              onChange={(e) => setEnd(e.target.value)}
              className="w-full bg-transparent text-[15px] font-semibold text-neutral-900 outline-none"
            />
          </label>
        </div>
        <p className="text-[14px] leading-relaxed text-neutral-500">
          Next you&rsquo;ll fill in where you&rsquo;re staying each night, how everyone gets there, and the plans. Anyone you
          invite can add their own flights.
        </p>
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-linen via-linen to-linen/0 pt-6">
        <div className="mx-auto max-w-xl space-y-2.5 px-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6">
          {error ? (
            <p className="text-center text-[13px] font-medium text-rose-700">{error}</p>
          ) : (
            <p className="truncate text-center text-[13px] font-medium text-neutral-500">
              {days >= 1 ? `${tripLabel(start, days)} · ${days} ${days === 1 ? "day" : "days"}` : "Pick the dates"}
            </p>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={sending}
            className="flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-fuchsia-700 text-[16px] font-semibold text-white shadow-[0_12px_26px_rgba(181,82,74,0.25)] transition hover:bg-fuchsia-800 disabled:opacity-70"
          >
            {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
            Create trip
            {!sending && <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.4} />}
          </button>
        </div>
      </footer>
    </>
  );
}
