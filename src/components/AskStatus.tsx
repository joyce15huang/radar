"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageCircle, Minus, PartyPopper, Plus, Target } from "lucide-react";
import { setGoal } from "@/app/tipping-actions";
import { clientTimeZone, isoFromLocal, localFromIso } from "@/lib/localDateTime";
import type { Tipping } from "@/lib/tipping";

const CARD = "rounded-[18px] bg-white shadow-[0_8px_24px_rgba(80,50,35,0.07)]";

const dayLabel = (iso: string, tz: string) =>
  new Date(iso).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz });

/**
 * "On at 4 by Fri": how close the plan is to happening. Reaching the goal locks
 * it ("It's on!"); missing the deadline lets it lapse quietly. The host sets the
 * goal in Edit mode.
 */
export function AskStatus({ eventId, t, isHost, editing }: { eventId: string; t: Tipping; isHost: boolean; editing: boolean }) {
  const tz = clientTimeZone();
  const [open, setOpen] = useState(false);
  const canEdit = isHost && editing;

  if (open && canEdit) return <GoalEditor eventId={eventId} t={t} tz={tz} onDone={() => setOpen(false)} />;

  if (!t.goal) {
    if (!canEdit) return null;
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-12 w-full items-center justify-center gap-1.5 rounded-[16px] border-[1.5px] border-dashed border-neutral-300 text-[15px] font-semibold text-fuchsia-800 transition hover:bg-white/60"
      >
        <Target className="h-4 w-4" /> Set a goal: on at how many?
      </button>
    );
  }

  const edit = canEdit ? { onClick: () => setOpen(true), role: "button" as const, tabIndex: 0 } : {};

  if (t.lockedAt)
    return (
      <div {...edit} className={`flex items-center gap-3 rounded-[18px] bg-fuchsia-700 px-4 py-3.5 text-white ${canEdit ? "cursor-pointer" : ""}`}>
        <PartyPopper className="h-6 w-6 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-extrabold">It&rsquo;s on!</p>
          <p className="text-[13px] text-white/85">{t.inCount} in · the goal was {t.goal}</p>
        </div>
      </div>
    );

  if (t.lapsedAt)
    return (
      <div {...edit} className={`${CARD} px-4 py-3.5 ${canEdit ? "cursor-pointer" : ""}`}>
        <p className="text-[15px] font-bold text-neutral-500">Didn&rsquo;t come together</p>
        <p className="text-[13px] text-neutral-500">
          {t.inCount} of {t.goal} in by {t.decideBy ? dayLabel(t.decideBy, tz) : "the deadline"}
          {canEdit ? " · tap to set a new goal" : ""}
        </p>
      </div>
    );

  const left = Math.max(0, t.goal - t.inCount);
  return (
    <div {...edit} className={`${CARD} px-4 py-3.5 ${canEdit ? "cursor-pointer" : ""}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-extrabold tracking-[0.06em] text-fuchsia-800">ON AT {t.goal}</span>
        {t.decideBy && <span className="text-[12px] font-medium text-neutral-500">decide by {dayLabel(t.decideBy, tz)}</span>}
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-[34px] font-extrabold leading-none tracking-tight text-neutral-900">
          {t.inCount}/{t.goal}
        </span>
        <span className="text-[14px] text-neutral-600">in · {left} more and it&rsquo;s on</span>
      </div>
      <div className="mt-2.5 flex gap-1" aria-hidden>
        {Array.from({ length: Math.min(t.goal, 24) }, (_, i) => (
          <span key={i} className={`h-2 flex-1 rounded-full ${i < t.inCount ? "bg-fuchsia-700" : "bg-neutral-200"}`} />
        ))}
      </div>
    </div>
  );
}

function GoalEditor({ eventId, t, tz, onDone }: { eventId: string; t: Tipping; tz: string; onDone: () => void }) {
  const router = useRouter();
  const [n, setN] = useState(t.goal ?? Math.max(3, t.inCount + 1));
  const [by, setBy] = useState(t.decideBy ? (localFromIso(t.decideBy, tz)?.date ?? "") : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(goal: number | null) {
    setBusy(true);
    setError(null);
    const decideBy = goal && by ? isoFromLocal(by, "23:59", tz) : null;
    const res = await setGoal({ eventId, goal, decideBy });
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Couldn't save.");
    onDone();
    router.refresh();
  }

  const step = "flex h-9 w-9 items-center justify-center rounded-[10px] bg-neutral-100 text-neutral-900 transition hover:bg-neutral-200 disabled:opacity-40";
  return (
    <div className={`${CARD} space-y-3.5 p-4`}>
      <div className="flex items-center gap-3">
        <span className="flex-1 text-[15px] font-semibold text-neutral-900">It&rsquo;s on at</span>
        <div className="flex items-center gap-1 rounded-xl bg-white p-1 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <button type="button" aria-label="Fewer" onClick={() => setN((x) => Math.max(2, x - 1))} disabled={n <= 2} className={step}>
            <Minus className="h-4 w-4" strokeWidth={2.4} />
          </button>
          <span className="w-10 text-center text-[20px] font-bold text-neutral-900">{n}</span>
          <button type="button" aria-label="More" onClick={() => setN((x) => Math.min(500, x + 1))} className={step}>
            <Plus className="h-4 w-4" strokeWidth={2.4} />
          </button>
        </div>
        <span className="text-[14px] text-neutral-600">people in</span>
      </div>
      <label className="flex items-center gap-3">
        <span className="flex-1 text-[15px] font-semibold text-neutral-900">Decide by</span>
        <input
          type="date"
          value={by}
          min={localFromIso(new Date().toISOString(), tz)?.date}
          onChange={(e) => setBy(e.target.value)}
          className="h-10 rounded-xl bg-neutral-100 px-3 text-[15px] text-neutral-900 outline-none"
        />
      </label>
      {error && <p className="text-[13px] font-medium text-rose-600">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        {t.goal ? (
          <button type="button" onClick={() => save(null)} disabled={busy} className="text-[13px] font-semibold text-fuchsia-700 hover:underline">
            Remove goal
          </button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button type="button" onClick={onDone} disabled={busy} className="h-9 rounded-[10px] bg-neutral-100 px-3.5 text-[13px] font-semibold text-neutral-800">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => save(n)}
            disabled={busy}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-neutral-900 px-3.5 text-[13px] font-semibold text-white disabled:opacity-60"
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The "It's on!" moment: full screen, once per plan (or whenever opened from
 * the It's on! notification). Made to be screenshotted.
 */
export function ItsOn({
  eventId,
  title,
  when,
  inCount,
  lockedAt,
  force,
}: {
  eventId: string;
  title: string;
  when: string;
  inCount: number;
  lockedAt: string;
  force: boolean;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const key = `paika-on-${eventId}-${lockedAt}`;
    let seen = false;
    try {
      seen = localStorage.getItem(key) === "1";
      localStorage.setItem(key, "1");
    } catch {}
    if (force || !seen) setShow(true);
  }, [eventId, lockedAt, force]);
  if (!show) return null;
  return (
    <div role="dialog" aria-label="It's on" className="fixed inset-0 z-[60] flex flex-col bg-fuchsia-700 px-6 pb-[calc(2rem+env(safe-area-inset-bottom))] pt-[calc(3rem+env(safe-area-inset-top))] text-white">
      <div className="flex flex-1 flex-col justify-center">
        <PartyPopper className="h-14 w-14 animate-[onPop_420ms_ease-out_both] motion-reduce:animate-none" strokeWidth={1.6} />
        <p className="mt-6 text-[64px] font-extrabold leading-[0.95] tracking-tight">It&rsquo;s on!</p>
        <p className="mt-5 break-words text-[26px] font-bold leading-tight">{title}</p>
        {when && when !== "Voting on a time" && <p className="mt-1.5 text-[17px] text-white/85">{when}</p>}
        <p className="mt-6 text-[17px] font-semibold text-white/90">{inCount} people are in</p>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Link href={`/chat/${eventId}`} className="flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-white text-[15px] font-bold text-fuchsia-800">
          <MessageCircle className="h-4 w-4" /> Open chat
        </Link>
        <button type="button" onClick={() => setShow(false)} className="h-[52px] rounded-2xl bg-white/15 text-[15px] font-bold text-white">
          See the plan
        </button>
      </div>
      <style>{`@keyframes onPop{0%{opacity:0;transform:scale(.5) rotate(-12deg)}70%{transform:scale(1.15) rotate(4deg)}100%{opacity:1;transform:none}}`}</style>
    </div>
  );
}
