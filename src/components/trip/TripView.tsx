"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2, MessageCircle, PenLine } from "lucide-react";
import { clientTimeZone } from "@/lib/localDateTime";
import { addDays, tripLabel } from "@/lib/itinerary";
import { buildSchedule, type Leg, type PlanItem, type Stay } from "@/lib/trip";
import { setTripDates } from "@/app/trip-actions";
import { CARD, dayOf, Faces } from "./bits";
import { StaysGrid, StaysList, StayView } from "./StaysGrid";
import { PlanMenu } from "@/components/PlanMenu";
import { ShareButton } from "@/components/ShareButton";
import { labelAt, ScheduleEdit, type OpenBooking } from "./ScheduleEdit";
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

type Tab = "itinerary" | "schedule" | "bookings" | "crew";

/**
 * A trip's page. View mode by default: tasks first (things to do before), then
 * Schedule · Itinerary · Bookings · Costs. Edit turns on the editors.
 */
export function TripView({
  eventId,
  title,
  start,
  days,
  stays,
  legs,
  plans,
  post,
  postBody,
  me,
  isHost,
  rsvp,
  people,
  tasks,
  openTasks = 0,
  costs,
  hostMenu = null,
}: {
  eventId: string;
  title: string;
  start: string;
  days: number;
  stays: Stay[];
  legs: Leg[];
  plans: PlanItem[];
  post: PostCard;
  /** The write-up, rendered on the server (only when there is one). */
  postBody: React.ReactNode;
  me: string;
  isHost: boolean;
  /** Kept for callers; the chat is now an icon in the header. */
  chat?: React.ReactNode;
  rsvp: React.ReactNode;
  people: React.ReactNode;
  tasks: React.ReactNode;
  /** Tasks not done yet: the number on the Tasks tab. */
  openTasks?: number;
  costs: React.ReactNode;
  /** Kept for callers; the ⋯ menu is built here now (Edit + the host's Delete). */
  menu?: React.ReactNode;
  /** The host's own card + whether anyone else is on it (for Delete / Cancel plan in ⋯). */
  hostMenu?: { cardId: string; hasGuests: boolean } | null;
}) {
  // A fresh trip opens in edit mode, where the filling-in happens.
  const empty = stays.length + legs.length + plans.length === 0 && !post.has;
  const [editing, setEditing] = useState(empty);
  const [tab, setTab] = useState<Tab>(empty ? "bookings" : post.has ? "itinerary" : "schedule");
  const [editStay, setEditStay] = useState<string | null>(null);
  // A ride or plan opened from the schedule: its editor starts open under Bookings.
  const [editItem, setEditItem] = useState<string | null>(null);
  const openBooking: OpenBooking = (kind, id) => {
    setEditing(true);
    setTab("bookings");
    if (kind === "stay") {
      setEditStay(id);
      setEditItem(null);
    } else {
      setEditItem(id);
      setEditStay(null);
    }
  };
  // "Schedule ›" links (from the itinerary) land here with ?tab=schedule.
  const askedTab = useSearchParams().get("tab");
  useEffect(() => {
    if (askedTab === "schedule" || askedTab === "bookings" || askedTab === "tasks" || askedTab === "crew") {
      setEditing(false);
      // Old ?tab=tasks links land on Crew, where Tasks now lives.
      setTab(askedTab === "tasks" ? "crew" : askedTab);
      window.scrollTo({ top: 0 });
    }
  }, [askedTab]);

  const tabs: [Tab, string][] = editing
    ? [
        ["schedule", "Schedule"],
        ["bookings", "Bookings"],
      ]
    : [
        ...(post.has ? ([["itinerary", "Itinerary"]] as [Tab, string][]) : []),
        ["schedule", "Schedule"],
        ["bookings", "Bookings"],
        // Who's coming, who's doing what, who owes what: one tab.
        ["crew", "Crew"],
      ];
  const shown: Tab = tabs.some(([k]) => k === tab) ? tab : "schedule";

  const header = (
    <header>
      {!editing && post.cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.cover} alt="" className="mb-4 aspect-[16/9] w-full rounded-2xl object-cover" />
      )}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-bold uppercase tracking-[0.06em] text-fuchsia-800">
            Trip · {days} {days === 1 ? "day" : "days"}
          </p>
          <h1 className="text-[28px] font-bold leading-tight tracking-tight text-neutral-900">{title}</h1>
          <p className="text-[14px] text-neutral-500">{tripLabel(start, days)}</p>
        </div>
        <div className="mt-1 flex shrink-0 items-center gap-2">
        {!editing && (
          <Link
            href={`/chat/${eventId}`}
            aria-label="Chat"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 text-neutral-900 hover:bg-neutral-100"
          >
            <MessageCircle className="h-[18px] w-[18px]" />
          </Link>
        )}
        {editing ? (
          <button
            type="button"
            onClick={() => {
              setEditing(false);
              setEditStay(null);
              setEditItem(null);
            }}
            className="shrink-0 rounded-full bg-neutral-900 px-4 py-1.5 text-[14px] font-bold text-white"
          >
            Done
          </button>
        ) : (
          <>
            <ShareButton eventId={eventId} title={title} />
            {/* Edit lives in ⋯ (with the host's Delete / Cancel plan). */}
            <PlanMenu
              eventId={eventId}
              cardId={hostMenu?.cardId}
              hasGuests={hostMenu?.hasGuests ?? false}
              canDelete={!!hostMenu}
              onEdit={() => {
                setEditing(true);
                setEditStay(null);
                setEditItem(null);
              }}
            />
          </>
        )}
        </div>
      </div>
      {!editing && post.intro && <p className="mt-3 text-[16px] leading-relaxed text-neutral-900">{post.intro}</p>}
    </header>
  );

  // Swipe left / right on the content to move between tabs (not while typing or dragging).
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  const go = (dir: 1 | -1) => {
    const i = tabs.findIndex(([k]) => k === shown);
    const next = tabs[i + dir];
    if (!next) return;
    setTab(next[0]);
    setEditStay(null);
    setEditItem(null);
  };
  const swipeHandlers = {
    onTouchStart: (e: React.TouchEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, [contenteditable='true'], [data-noswipe], .touch-none, [role='dialog']")) {
        swipe.current = null;
        return;
      }
      swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const s = swipe.current;
      swipe.current = null;
      if (!s) return;
      const dx = e.changedTouches[0].clientX - s.x;
      const dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8 && Date.now() - s.t < 700) go(dx < 0 ? 1 : -1);
    },
  };

  return (
    <div className="space-y-5">
      <div className="-mb-3 flex h-12 items-center">
        {editing ? (
          <button
            type="button"
            aria-label="Back to the trip"
            onClick={() => {
              setEditing(false);
              setEditStay(null);
              setEditItem(null);
            }}
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-neutral-900 transition hover:bg-neutral-200/60"
          >
            <ChevronLeft className="h-6 w-6" strokeWidth={2.2} />
          </button>
        ) : (
          <Link
            href="/calendar"
            aria-label="Back to Calendar"
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-neutral-900 transition hover:bg-neutral-200/60"
          >
            <ChevronLeft className="h-6 w-6" strokeWidth={2.2} />
          </Link>
        )}
      </div>
      {header}

      {editing ? (
        <Link href={`/event/${eventId}/itinerary/edit`} className={`${CARD} flex items-center gap-3 px-3.5 py-3`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#F6EFE8]">
            <PenLine className="h-[18px] w-[18px] text-neutral-600" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold text-neutral-900">{post.has ? "Edit itinerary" : "Write itinerary"}</span>
            {post.has && post.title && <span className="block truncate text-[13px] text-neutral-500">{post.title}</span>}
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400" />
        </Link>
      ) : (
        <>
          {rsvp}
        </>
      )}

      <div>
        <div role="tablist" className="flex gap-4 overflow-x-auto border-b border-neutral-200 [scrollbar-width:none]">
          {tabs.map(([k, label]) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={shown === k}
              onClick={() => {
                setTab(k);
                setEditStay(null);
                setEditItem(null);
              }}
              className={`-mb-px shrink-0 border-b-2 py-2 text-[15px] ${
                shown === k ? "border-neutral-900 font-bold text-neutral-900" : "border-transparent font-semibold text-neutral-500"
              }`}
            >
              {label}
              {k === "crew" && openTasks > 0 && (
                <span
                  aria-label={`${openTasks} not done`}
                  className="ml-1 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-fuchsia-700 px-1 align-[1px] text-[11px] font-bold text-white"
                >
                  {openTasks}
                </span>
              )}
            </button>
          ))}
        </div>

        <div className="min-h-[50vh] pt-4" {...swipeHandlers}>
          {shown === "schedule" &&
            (editing ? (
              <ScheduleEdit eventId={eventId} start={start} days={days} stays={stays} legs={legs} plans={plans} onOpenBooking={openBooking} />
            ) : (
              <Schedule
                start={start}
                days={days}
                stays={stays}
                legs={legs}
                plans={plans}
                onEditStay={(id) => {
                  setEditing(true);
                  setEditStay(id);
                  setTab("bookings");
                }}
              />
            ))}
          {shown === "itinerary" && (
            <article>
              <h2 className="text-[24px] font-bold leading-tight tracking-tight text-neutral-900">{post.title || "How the trip goes"}</h2>
              <p className="mt-1 text-[13px] text-neutral-500">
                {[post.by && `By ${post.by}`, `${post.minutes} min read`].filter(Boolean).join(" · ")}
              </p>
              <div className="mt-3">{postBody}</div>
            </article>
          )}
          {shown === "bookings" &&
            (editing ? (
              <div className="space-y-6">
                {isHost && <DatesRow eventId={eventId} start={start} days={days} />}
                <StaysGrid key={editStay ?? "grid"} eventId={eventId} start={start} days={days} stays={stays} editId={editStay} />
                <RidesSection key={`r${editItem}`} eventId={eventId} start={start} days={days} legs={legs} me={me} isHost={isHost} editId={editItem} />
                <PlansSection key={`p${editItem}`} eventId={eventId} start={start} days={days} plans={plans} editId={editItem} />
              </div>
            ) : (
              <div className="space-y-6">
                <StaysList
                  start={start}
                  days={days}
                  stays={stays}
                  onEdit={(id) => {
                    setEditing(true);
                    setEditStay(id);
                  }}
                />
                <RidesSection eventId={eventId} start={start} days={days} legs={legs} me={me} isHost={isHost} readOnly />
                <PlansSection eventId={eventId} start={start} days={days} plans={plans} readOnly />
                {stays.length + legs.length + plans.length === 0 && <p className="text-[14px] text-neutral-400">Nothing booked yet.</p>}
              </div>
            ))}
          {/* Kept mounted from the start (just hidden): their data loads alongside the page,
              once, so switching tabs is instant, like Bookings. */}
          <div hidden={shown !== "crew"} className="space-y-8">
            {people}
            {tasks}
            {costs}
          </div>
        </div>
      </div>

    </div>
  );
}

function Schedule({
  start,
  days,
  stays,
  legs,
  plans,
  onEditStay,
}: {
  start: string;
  days: number;
  stays: Stay[];
  legs: Leg[];
  plans: PlanItem[];
  onEditStay: (id: string) => void;
}) {
  const sched = buildSchedule(days, stays, legs, plans);
  const [viewing, setViewing] = useState<Stay | null>(null);
  return (
    <div className="space-y-4">
      {sched.map((d, i) => (
        <div key={i}>
          <h4 className="mb-2 flex items-baseline gap-2 px-1 text-[15px] font-bold text-neutral-900">
            Day {i + 1} <span className="text-[14px] font-normal text-neutral-500">{dayOf(start, i)}</span>
          </h4>
          {/* One card per stop, like the Calendar: time on the left, darker bar = booked, light = written on the schedule. */}
          <div className="space-y-2">
            {d.items.length === 0 && !d.stay ? (
              <p className="pl-[68px] text-[14px] text-neutral-400">Free day</p>
            ) : (
              d.items.map((it, idx) => (
                <div key={it.key} className="flex items-start gap-2.5">
                  <span className="w-[58px] shrink-0 whitespace-nowrap pt-3.5 text-right text-[13px] font-bold text-fuchsia-800">
                    {labelAt(d.items, idx)}
                  </span>
                  <div className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl bg-white px-3.5 py-3 shadow-[0_6px_18px_rgba(80,50,35,0.06)]">
                    <span className={`w-1 shrink-0 self-stretch rounded ${it.free ? "bg-[#E2A99A]" : "bg-[#B5524A]"}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[16px] text-neutral-900">{it.title}</span>
                      {it.sub && <span className="mt-0.5 block break-words text-[13px] text-neutral-500">{it.sub}</span>}
                      {it.conf && (
                        <span className="mt-1 inline-block rounded-md bg-[#F6EFE8] px-1.5 py-0.5 text-[12px] font-bold tracking-wide text-neutral-700">
                          Conf {it.conf}
                        </span>
                      )}
                    </span>
                    {it.riders && <Faces people={it.riders} size={20} />}
                  </div>
                </div>
              ))
            )}
            {/* Where people sleep: one quiet line closing the day. */}
            {d.stay && (
              <button
                type="button"
                onClick={() => setViewing(d.stay)}
                aria-label={`Stay: ${d.stay.name}`}
                className="block w-full break-words py-0.5 pl-[86px] text-left text-[13px] text-neutral-500"
              >
                Stay · <span className="font-semibold text-neutral-900">{d.stay.name}</span>
              </button>
            )}
          </div>
        </div>
      ))}
      {viewing && (
        <StayView
          stay={viewing}
          start={start}
          onClose={() => setViewing(null)}
          onEdit={() => {
            const id = viewing.id;
            setViewing(null);
            onEditStay(id);
          }}
        />
      )}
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
