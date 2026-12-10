"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BedDouble, ChevronRight, Loader2, PenLine, Ticket } from "lucide-react";
import { clientTimeZone } from "@/lib/localDateTime";
import { addDays, tripLabel } from "@/lib/itinerary";
import { buildSchedule, shortTime, type Leg, type PlanItem, type Stay } from "@/lib/trip";
import { setTripDates } from "@/app/trip-actions";
import { CARD, dayOf, Faces, MODE_ICON } from "./bits";
import { StaysGrid } from "./StaysGrid";
import { RidesSection } from "./RidesSection";
import { PlansSection } from "./PlansSection";

export interface PostCard {
  has: boolean;
  title: string;
  by: string | null;
  minutes: number;
  cover: string | null;
  intro: string;
}

type Tab = "schedule" | "bookings" | "tasks" | "costs";

/** A trip's page: cover + intro from the write-up, then Schedule · Bookings · Costs. */
export function TripView({
  eventId,
  title,
  start,
  days,
  stays,
  legs,
  plans,
  post,
  me,
  isHost,
  chat,
  rsvp,
  people,
  tasks,
  costs,
}: {
  eventId: string;
  title: string;
  start: string;
  days: number;
  stays: Stay[];
  legs: Leg[];
  plans: PlanItem[];
  post: PostCard;
  me: string;
  isHost: boolean;
  chat: React.ReactNode;
  rsvp: React.ReactNode;
  people: React.ReactNode;
  tasks: React.ReactNode;
  costs: React.ReactNode;
}) {
  // A fresh trip opens on Bookings, where the filling-in happens.
  const empty = stays.length + legs.length + plans.length === 0;
  const [tab, setTab] = useState<Tab>(empty ? "bookings" : "schedule");

  return (
    <div className="space-y-5">
      <header>
        {post.cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.cover} alt="" className="mb-4 aspect-[16/9] w-full rounded-2xl object-cover" />
        )}
        <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-fuchsia-800">
          Trip · {days} {days === 1 ? "day" : "days"}
        </p>
        <h1 className="text-[28px] font-bold leading-tight tracking-tight text-neutral-900">{title}</h1>
        <p className="text-[14px] text-neutral-500">{tripLabel(start, days)}</p>
        {post.intro && <p className="mt-3 text-[16px] leading-relaxed text-neutral-900">{post.intro}</p>}
      </header>

      {rsvp}

      <Link href={`/event/${eventId}/itinerary${post.has ? "" : "/edit"}`} className={`${CARD} flex overflow-hidden`}>
        {post.has && post.cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={post.cover} alt="" className="w-24 shrink-0 object-cover" />
        ) : (
          <span className="flex w-16 shrink-0 items-center justify-center bg-[#F6EFE8]">
            <PenLine className="h-5 w-5 text-neutral-500" />
          </span>
        )}
        <span className="min-w-0 flex-1 px-3.5 py-3">
          <span className="block text-[12px] font-bold uppercase tracking-[0.05em] text-fuchsia-800">Itinerary</span>
          {post.has ? (
            <>
              <span className="mt-0.5 block truncate text-[16px] font-bold text-neutral-900">{post.title || "How the trip goes"}</span>
              <span className="block text-[13px] text-neutral-500">
                {[post.by && `By ${post.by}`, `${post.minutes} min read`].filter(Boolean).join(" · ")}
              </span>
            </>
          ) : (
            <>
              <span className="mt-0.5 block text-[16px] font-bold text-neutral-900">Write it up</span>
              <span className="block text-[13px] text-neutral-500">How the trip goes, in your words, with photos</span>
            </>
          )}
        </span>
        <ChevronRight className="mr-3 h-5 w-5 shrink-0 self-center text-neutral-400" />
      </Link>

      {chat}

      <div>
        <div role="tablist" className="flex gap-5 border-b border-neutral-200">
          {(
            [
              ["schedule", "Schedule"],
              ["bookings", "Bookings"],
              ["tasks", "Tasks"],
              ["costs", "Costs"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`-mb-px border-b-2 py-2 text-[15px] ${
                tab === k ? "border-neutral-900 font-bold text-neutral-900" : "border-transparent font-semibold text-neutral-500"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="pt-4">
          {tab === "schedule" && <Schedule start={start} days={days} stays={stays} legs={legs} plans={plans} onFill={() => setTab("bookings")} />}
          {tab === "bookings" && (
            <div className="space-y-6">
              {isHost && <DatesRow eventId={eventId} start={start} days={days} />}
              <StaysGrid eventId={eventId} start={start} days={days} stays={stays} />
              <RidesSection eventId={eventId} start={start} days={days} legs={legs} me={me} isHost={isHost} />
              <PlansSection eventId={eventId} start={start} days={days} plans={plans} />
            </div>
          )}
          {tab === "tasks" && tasks}
          {tab === "costs" && costs}
        </div>
      </div>

      {people}
    </div>
  );
}

function Schedule({
  start,
  days,
  stays,
  legs,
  plans,
  onFill,
}: {
  start: string;
  days: number;
  stays: Stay[];
  legs: Leg[];
  plans: PlanItem[];
  onFill: () => void;
}) {
  const sched = buildSchedule(days, stays, legs, plans);
  return (
    <div className="space-y-4">
      {sched.map((d, i) => (
        <div key={i}>
          <h4 className="mb-1.5 px-0.5 text-[15px] font-bold text-neutral-900">
            Day {i + 1} <span className="font-semibold text-neutral-500">· {dayOf(start, i)}</span>
          </h4>
          <div className={`${CARD} px-3.5 pb-2.5 pt-1.5`}>
            {d.items.length === 0 ? (
              <p className="py-2 text-[14px] text-neutral-400">Free day</p>
            ) : (
              d.items.map((it) => {
                const Icon = it.kind === "leg" && it.mode ? MODE_ICON[it.mode] : Ticket;
                return (
                  <div key={it.key} className="flex items-start gap-2.5 py-2">
                    <span className="w-[68px] shrink-0 pt-0.5 text-[13px] font-bold text-fuchsia-800">{shortTime(it.time)}</span>
                    <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-fuchsia-800" strokeWidth={1.9} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] text-neutral-900">{it.title}</span>
                      {it.sub && <span className="block text-[13px] text-neutral-500">{it.sub}</span>}
                    </span>
                    {it.riders && <Faces people={it.riders} size={20} />}
                  </div>
                );
              })
            )}
            {!d.lastDay && (
              <div className="mt-1 flex items-center gap-2 border-t border-dashed border-neutral-200 pt-2 text-[13px] text-neutral-500">
                <BedDouble className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                {d.stay ? (
                  <span className="truncate">
                    Night at <b className="font-semibold text-neutral-900">{d.stay.name}</b>
                  </span>
                ) : (
                  <button type="button" onClick={onFill} className="text-neutral-400 underline decoration-dotted underline-offset-2">
                    No stay yet
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function DatesRow({ eventId, start, days }: { eventId: string; start: string; days: number }) {
  const router = useRouter();
  const end0 = addDays(start, days - 1);
  const [s, setS] = useState(start);
  const [e, setE] = useState(end0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = s !== start || e !== end0;

  async function save() {
    setSaving(true);
    setError(null);
    const res = await setTripDates({ eventId, start: s, end: e, tz: clientTimeZone() });
    setSaving(false);
    if (!res.ok) return setError(res.error ?? "Couldn't change the dates.");
    router.refresh();
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["From", s, (v: string) => (setS(v), v > e && setE(v))],
            ["To", e, setE],
          ] as const
        ).map(([label, v, set]) => (
          <label key={label} className={`${CARD} px-3.5 py-2`}>
            <span className="block text-[11px] font-bold uppercase tracking-wide text-neutral-500">{label}</span>
            <input
              type="date"
              value={v}
              min={label === "To" ? s : undefined}
              onChange={(ev) => set(ev.target.value)}
              className="w-full bg-transparent text-[15px] font-semibold text-neutral-900 outline-none"
            />
          </label>
        ))}
      </div>
      {changed && (
        <div className="mt-2 flex items-center justify-end gap-3">
          {error && <span className="mr-auto text-[13px] font-medium text-rose-700">{error}</span>}
          <button type="button" onClick={() => (setS(start), setE(end0))} className="text-[14px] text-neutral-500">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="flex h-9 items-center gap-2 rounded-xl bg-neutral-900 px-4 text-[14px] font-bold text-white disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Change dates
          </button>
        </div>
      )}
    </div>
  );
}
