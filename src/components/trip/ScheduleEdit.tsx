"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, GripVertical, Loader2, Plus, X } from "lucide-react";
import {
  applyDrop,
  buildSchedule,
  isClockTime,
  nextPos,
  parseClock,
  schedKey,
  shortTime,
  SLOT_LABEL,
  type Leg,
  type PlanItem,
  type SchedItem,
  type Stay,
} from "@/lib/trip";
import { addPlan, movePlan, removeTripItem, updatePlan } from "@/app/trip-actions";
import { dayOf, Faces } from "./bits";

/** A booked thing on the schedule (a stay, ride or plan): tapping it opens it under Bookings. */
export type OpenBooking = (kind: "stay" | "leg" | "plan", id: string) => void;

/** The time column: a clock time, or the block name where a block starts (blank for the rest of it). */
export function labelAt(items: { time: string | null }[], i: number): string {
  const t = items[i]?.time ?? null;
  if (!t) return "";
  if (SLOT_LABEL[t]) return items[i - 1]?.time === t ? "" : SLOT_LABEL[t];
  return shortTime(t);
}

/** Edit mode: add a row under each day with +, change a time in place, drag plans to reorder. */
export function ScheduleEdit({
  eventId,
  start,
  days,
  stays,
  legs,
  plans,
  onOpenBooking,
}: {
  eventId: string;
  start: string;
  days: number;
  stays: Stay[];
  legs: Leg[];
  plans: PlanItem[];
  onOpenBooking: OpenBooking;
}) {
  const sched = buildSchedule(days, stays, legs, plans);
  return (
    <div className="space-y-4">
      {sched.map((d, i) => (
        <DayEdit key={i} eventId={eventId} day={i} date={dayOf(start, i)} items={d.items} stay={d.stay} plans={plans} onOpenBooking={onOpenBooking} />
      ))}
    </div>
  );
}

function DayEdit({
  eventId,
  day,
  date,
  items,
  stay,
  plans,
  onOpenBooking,
}: {
  eventId: string;
  day: number;
  date: string;
  items: SchedItem[];
  stay: Stay | null;
  plans: PlanItem[];
  onOpenBooking: OpenBooking;
}) {
  const router = useRouter();
  const [adding, setAdding] = useState<{ time: string | null; pos: number; text: string } | null>(null);
  // Shown right away while the save is on its way (cleared when the fresh list arrives).
  const [pending, setPending] = useState<string[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  useEffect(() => {
    setPending([]);
    setGone([]);
  }, [items.length]);
  const [picker, setPicker] = useState<string | null>(null); // row key with the time picker open
  const [busy, setBusy] = useState(false);
  // Renaming something written on the schedule: tap its text, type, Enter / tap away.
  const [renaming, setRenaming] = useState<{ key: string; text: string } | null>(null);
  const [renamed, setRenamed] = useState<Record<string, string>>({});
  const titles = items.map((it) => it.title).join("\n");
  useEffect(() => setRenamed({}), [titles]);
  const [drag, setDrag] = useState<{ from: number; y0: number; dy: number; to: number; mids: number[] } | null>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);

  async function saveNew() {
    const a = adding;
    setAdding(null);
    if (!a || !a.text.trim()) return;
    const title = a.text.trim();
    setPending((p) => [...p, title]);
    setBusy(true);
    // Written on the schedule: free text, not a booking.
    await addPlan({ eventId, title, day, endDay: day, time: a.time, pos: a.time ? null : a.pos, free: true });
    setBusy(false);
    router.refresh();
  }
  async function setTime(it: SchedItem, time: string | null) {
    setPicker(null);
    setBusy(true);
    // Clearing a time keeps the item where it is now.
    await movePlan(eventId, { id: it.id, time, pos: time ? null : schedKey(it) });
    setBusy(false);
    router.refresh();
  }
  async function rename(it: SchedItem, text: string) {
    setRenaming(null);
    const title = text.trim().slice(0, 100);
    const p = plans.find((x) => x.id === it.id);
    if (!p || !title || title === it.title) return;
    setRenamed((r) => ({ ...r, [it.key]: title }));
    setBusy(true);
    await updatePlan({
      eventId,
      id: p.id,
      title,
      day: p.day,
      endDay: p.endDay,
      time: p.time,
      pos: p.pos,
      free: p.free,
      note: p.note,
      links: p.links,
      photos: p.photos,
    });
    setBusy(false);
    router.refresh();
  }
  async function remove(it: SchedItem) {
    setGone((g) => [...g, it.key]);
    setBusy(true);
    await removeTripItem(eventId, it.id);
    setBusy(false);
    router.refresh();
  }
  async function drop(from: number, to: number) {
    if (from === to) return;
    const move = applyDrop(
      items.map((it) => ({ id: it.id, time: it.time, pos: it.pos })),
      from,
      to,
    );
    if (!move) return;
    setBusy(true);
    await movePlan(eventId, move);
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <h4 className="mb-2 flex items-baseline gap-2 px-1 text-[15px] font-bold text-neutral-900">
        Day {day + 1} <span className="text-[14px] font-normal text-neutral-500">{date}</span>
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-neutral-400" />}
      </h4>
      <div className="space-y-2">
        {items.map((it, i) => {
          const dragging = drag?.from === i;
          const showLine = drag && !dragging && drag.to === (i > drag.from ? i - 1 : i) && drag.to !== drag.from;
          const label = labelAt(items, i);
          const struck = dragging && drag && drag.to !== drag.from && it.time && isClockTime(it.time);
          if (gone.includes(it.key)) return null;
          return (
            <div key={it.key} className="relative">
              {showLine && <div className="absolute -top-[5px] left-[68px] right-0 h-0.5 rounded bg-fuchsia-800" />}
              <div
                ref={(el) => {
                  rows.current[i] = el;
                }}
                style={dragging && drag ? { transform: `translateY(${drag.dy}px)` } : undefined}
                className={`relative flex items-start gap-2.5 ${dragging ? "z-20 [&>div]:shadow-[0_14px_30px_rgba(80,50,35,0.22)]" : ""}`}
              >
                {it.movable ? (
                  <button
                    type="button"
                    onClick={() => setPicker(picker === it.key ? null : it.key)}
                    className={`flex w-[58px] shrink-0 justify-end whitespace-nowrap pt-3.5 text-right text-[13px] font-bold ${struck ? "text-neutral-300 line-through" : "text-fuchsia-800"}`}
                    aria-label={`Change time${label ? `, now ${label}` : ""}`}
                  >
                    {label || <Clock className="h-3.5 w-3.5 text-neutral-300" />}
                  </button>
                ) : (
                  <span className="w-[58px] shrink-0 whitespace-nowrap pt-3.5 text-right text-[13px] font-bold text-fuchsia-800">{label}</span>
                )}
                <div className={`flex min-w-0 flex-1 items-start gap-3 rounded-2xl bg-white px-3.5 py-3 shadow-[0_6px_18px_rgba(80,50,35,0.06)]`}>
                <span className={`w-1 shrink-0 self-stretch rounded ${it.free ? "bg-[#E2A99A]" : "bg-[#B5524A]"}`} />
                {renaming?.key === it.key ? (
                  <input
                    autoFocus
                    value={renaming.text}
                    aria-label="What"
                    maxLength={100}
                    onChange={(e) => setRenaming({ key: it.key, text: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") rename(it, renaming.text);
                      if (e.key === "Escape") setRenaming(null);
                    }}
                    onBlur={() => rename(it, renaming.text)}
                    className="min-w-0 flex-1 border-b-2 border-neutral-900 bg-transparent pb-0.5 text-[16px] text-neutral-900 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      it.free
                        ? setRenaming({ key: it.key, text: renamed[it.key] ?? it.title })
                        : onOpenBooking(it.kind, it.id)
                    }
                    aria-label={it.free ? `Rename ${it.title}` : `Edit ${it.title} in Bookings`}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block break-words text-[16px] text-neutral-900">{renamed[it.key] ?? it.title}</span>
                    {it.sub && <span className="mt-0.5 block break-words text-[13px] text-neutral-500">{it.sub}</span>}
                  </button>
                )}
                {it.riders && <Faces people={it.riders} size={20} />}
                {it.movable && (
                  <span
                    role="button"
                    aria-label={`Drag to move ${it.title}`}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowUp" && i > 0) drop(i, i - 1);
                      if (e.key === "ArrowDown" && i < items.length - 1) drop(i, i + 1);
                    }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      (e.target as HTMLElement).setPointerCapture(e.pointerId);
                      const mids = rows.current.slice(0, items.length).map((r) => {
                        const b = r?.getBoundingClientRect();
                        return b ? b.top + b.height / 2 : 0;
                      });
                      setDrag({ from: i, y0: e.clientY, dy: 0, to: i, mids });
                    }}
                    onPointerMove={(e) => {
                      if (!drag) return;
                      const others = drag.mids.filter((_, k) => k !== drag.from);
                      const to = others.filter((m) => m < e.clientY).length;
                      setDrag({ ...drag, dy: e.clientY - drag.y0, to });
                    }}
                    onPointerUp={() => {
                      const d = drag;
                      setDrag(null);
                      if (d) drop(d.from, d.to);
                    }}
                    onPointerCancel={() => setDrag(null)}
                    className="-mr-1 flex h-7 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-neutral-300 active:cursor-grabbing"
                  >
                    <GripVertical className="h-4 w-4" />
                  </span>
                )}
                {it.free && !dragging && (
                  <button
                    type="button"
                    aria-label={`Delete ${it.title}`}
                    onClick={() => remove(it)}
                    className="-mr-1.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-neutral-300 hover:bg-neutral-100 hover:text-rose-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
                </div>
              </div>
              {picker === it.key && (
                <TimePicker value={it.time} onPick={(t) => setTime(it, t)} onClose={() => setPicker(null)} />
              )}
            </div>
          );
        })}

        {drag && drag.from !== items.length - 1 && drag.to === items.length - 1 && <div className="ml-[68px] h-0.5 rounded bg-fuchsia-800" />}

        {pending.map((t, k) => (
          <div key={`p${k}`} className="flex items-start gap-2.5 opacity-60">
            <span className="w-[58px] shrink-0" />
            <div className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl bg-white px-3.5 py-3 shadow-[0_6px_18px_rgba(80,50,35,0.06)]">
              <span className="w-1 shrink-0 self-stretch rounded bg-[#E2A99A]" />
              <span className="min-w-0 flex-1 break-words text-[16px] text-neutral-900">{t}</span>
            </div>
          </div>
        ))}

        {adding ? (
          <div className="relative">
            <div className="flex items-start gap-2.5">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setPicker(picker === "new" ? null : "new")}
                aria-label="Set a time"
                className="flex w-[58px] shrink-0 justify-end whitespace-nowrap pt-3.5 text-right text-[13px] font-bold text-fuchsia-800"
              >
                {adding.time ? shortTime(adding.time) : <Clock className="h-3.5 w-3.5 text-neutral-300" />}
              </button>
              <div className="flex min-w-0 flex-1 items-start gap-3 rounded-2xl bg-white px-3.5 py-3 shadow-[0_6px_18px_rgba(80,50,35,0.06)] ring-2 ring-fuchsia-200">
              <span className="w-1 shrink-0 self-stretch rounded bg-[#E2A99A]" />
              <input
                autoFocus
                value={adding.text}
                aria-label="What"
                onChange={(e) => setAdding({ ...adding, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") saveNew();
                  if (e.key === "Escape") setAdding(null);
                }}
                onBlur={() => picker !== "new" && saveNew()}
                maxLength={100}
                className="min-w-0 flex-1 bg-transparent text-[16px] text-neutral-900 outline-none"
              />
              </div>
            </div>
            {picker === "new" && (
              <TimePicker
                value={adding.time}
                onPick={(t) => {
                  setAdding({ ...adding, time: t });
                  setPicker(null);
                }}
                onClose={() => setPicker(null)}
              />
            )}
          </div>
        ) : (
          <div className="ml-[68px] flex justify-center">
            <button
              type="button"
              aria-label={`Add to day ${day + 1}`}
              onClick={() => setAdding({ time: null, pos: nextPos(items), text: "" })}
              className="flex h-8 w-8 items-center justify-center rounded-full text-fuchsia-800 hover:bg-fuchsia-50"
            >
              <Plus className="h-6 w-6" strokeWidth={2.6} />
            </button>
          </div>
        )}

        {stay && (
          <button
            type="button"
            onClick={() => onOpenBooking("stay", stay.id)}
            aria-label={`Edit ${stay.name} in Bookings`}
            className="block w-full break-words py-0.5 pl-[86px] text-left text-[13px] text-neutral-500"
          >
            Stay · <span className="font-semibold text-neutral-900">{stay.name}</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** A clock time, or none (the item keeps its place). */
function TimePicker({ value, onPick, onClose }: { value: string | null; onPick: (t: string | null) => void; onClose: () => void }) {
  const [text, setText] = useState(value && isClockTime(value) ? shortTime(value) : "");
  const [bad, setBad] = useState(false);
  const set = () => {
    const t = parseClock(text);
    if (t) onPick(t);
    else setBad(true);
  };
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden />
      <div role="dialog" aria-label="Time" className="absolute left-0 top-full z-40 -mt-1 w-[250px] rounded-2xl bg-white p-2.5 shadow-[0_12px_32px_rgba(80,50,35,0.2)] ring-1 ring-black/5">
        <div className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 ${bad ? "border-rose-400" : "border-neutral-200"}`}>
          <Clock className="h-4 w-4 shrink-0 text-neutral-500" />
          <input
            autoFocus
            value={text}
            aria-label="Time"
            onChange={(e) => {
              setText(e.target.value);
              setBad(false);
            }}
            onKeyDown={(e) => e.key === "Enter" && set()}
            className="min-w-0 flex-1 bg-transparent text-[15px] text-neutral-900 outline-none"
          />
          {text.trim() && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={set} className="text-[13px] font-bold text-fuchsia-800">
              Set
            </button>
          )}
        </div>
        {value && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onPick(null)}
            className="mt-1.5 w-full rounded-lg px-2.5 py-2 text-left text-[14px] font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            No time
          </button>
        )}
      </div>
    </>
  );
}
