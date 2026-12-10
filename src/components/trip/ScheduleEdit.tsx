"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BedDouble, Clock, GripVertical, Loader2, Plus, Ticket } from "lucide-react";
import {
  applyDrop,
  buildSchedule,
  nextSlot,
  parseClock,
  shortTime,
  SLOT_LABEL,
  type Leg,
  type PlanItem,
  type SchedItem,
  type Stay,
} from "@/lib/trip";
import { addPlan, reorderPlans, updatePlan } from "@/app/trip-actions";
import { CARD, dayOf, Faces, MODE_ICON } from "./bits";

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
}: {
  eventId: string;
  start: string;
  days: number;
  stays: Stay[];
  legs: Leg[];
  plans: PlanItem[];
}) {
  const sched = buildSchedule(days, stays, legs, plans);
  return (
    <div className="space-y-4">
      {sched.map((d, i) => (
        <DayEdit key={i} eventId={eventId} day={i} date={dayOf(start, i)} items={d.items} stay={d.stay} plans={plans} />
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
}: {
  eventId: string;
  day: number;
  date: string;
  items: SchedItem[];
  stay: Stay | null;
  plans: PlanItem[];
}) {
  const router = useRouter();
  const [adding, setAdding] = useState<{ time: string; text: string } | null>(null);
  const [picker, setPicker] = useState<string | null>(null); // row key with the time picker open
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<{ from: number; y0: number; dy: number; to: number; mids: number[] } | null>(null);
  const rows = useRef<(HTMLDivElement | null)[]>([]);

  const planOf = (id: string) => plans.find((p) => p.id === id);

  async function saveNew() {
    const a = adding;
    setAdding(null);
    if (!a || !a.text.trim()) return;
    setBusy(true);
    await addPlan({ eventId, title: a.text.trim(), day, endDay: day, time: a.time, order: Math.min(999, items.length) });
    setBusy(false);
    router.refresh();
  }
  async function setTime(id: string, time: string) {
    setPicker(null);
    const p = planOf(id);
    if (!p) return;
    setBusy(true);
    await updatePlan({ eventId, id, title: p.title, day: p.day, endDay: p.endDay, time, order: p.order, note: p.note, links: p.links, photos: p.photos });
    setBusy(false);
    router.refresh();
  }
  async function drop(from: number, to: number) {
    if (from === to) return;
    const updates = applyDrop(
      items.map((it) => ({ id: it.id, time: it.time, order: it.order, movable: it.movable })),
      from,
      to,
    );
    setBusy(true);
    await reorderPlans(eventId, updates);
    setBusy(false);
    router.refresh();
  }

  return (
    <div>
      <h4 className="mb-1.5 flex items-center gap-2 px-0.5 text-[15px] font-bold text-neutral-900">
        Day {day + 1} <span className="font-semibold text-neutral-500">· {date}</span>
        {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-neutral-400" />}
      </h4>
      <div className={`${CARD} px-3.5 pb-1.5 pt-1.5`}>
        {items.map((it, i) => {
          const Icon = it.kind === "leg" && it.mode ? MODE_ICON[it.mode] : Ticket;
          const dragging = drag?.from === i;
          const showLine = drag && !dragging && drag.to === (i > drag.from ? i - 1 : i) && drag.to !== drag.from;
          const label = labelAt(items, i);
          const struck = dragging && drag && drag.to !== drag.from && it.time && /^\d\d:\d\d$/.test(it.time);
          return (
            <div key={it.key} className="relative">
              {showLine && <div className="absolute -top-px left-[78px] right-0 h-0.5 rounded bg-fuchsia-800" />}
              <div
                ref={(el) => {
                  rows.current[i] = el;
                }}
                style={dragging && drag ? { transform: `translateY(${drag.dy}px)` } : undefined}
                className={`relative flex items-start gap-2.5 py-2 ${
                  dragging ? "z-20 -mx-2.5 rounded-xl bg-white px-2.5 shadow-[0_14px_30px_rgba(80,50,35,0.22)]" : ""
                }`}
              >
                {it.movable ? (
                  <button
                    type="button"
                    onClick={() => setPicker(picker === it.key ? null : it.key)}
                    className={`w-[68px] shrink-0 pt-0.5 text-left text-[13px] font-bold ${struck ? "text-neutral-300 line-through" : "text-fuchsia-800"}`}
                    aria-label={`Change time${label ? `, now ${label}` : ""}`}
                  >
                    {label || " "}
                  </button>
                ) : (
                  <span className="w-[68px] shrink-0 pt-0.5 text-[13px] font-bold text-fuchsia-800">{label}</span>
                )}
                <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-fuchsia-800" strokeWidth={1.9} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] text-neutral-900">{it.title}</span>
                  {it.sub && <span className="block text-[13px] text-neutral-500">{it.sub}</span>}
                </span>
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
              </div>
              {picker === it.key && (
                <TimePicker value={it.time} onPick={(t) => setTime(it.id, t)} onClose={() => setPicker(null)} />
              )}
            </div>
          );
        })}

        {drag && drag.from !== items.length - 1 && drag.to === items.length - 1 && <div className="ml-[78px] h-0.5 rounded bg-fuchsia-800" />}

        {adding ? (
          <div className="relative">
            <div className="flex items-center gap-2.5 py-2">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setPicker(picker === "new" ? null : "new")}
                className="w-[68px] shrink-0 text-left text-[13px] font-bold text-fuchsia-800 underline decoration-dotted underline-offset-[3px]"
              >
                {shortTime(adding.time)}
              </button>
              <Ticket className="h-[18px] w-[18px] shrink-0 text-fuchsia-800" strokeWidth={1.9} />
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
                className="min-w-0 flex-1 bg-transparent text-[15px] text-neutral-900 outline-none"
              />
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
          <div className="flex justify-center py-1">
            <button
              type="button"
              aria-label={`Add to day ${day + 1}`}
              onClick={() => setAdding({ time: nextSlot(items[items.length - 1]), text: "" })}
              className="flex h-8 w-8 items-center justify-center rounded-full text-fuchsia-800 hover:bg-fuchsia-50"
            >
              <Plus className="h-6 w-6" strokeWidth={2.6} />
            </button>
          </div>
        )}

        {stay && (
          <div className="flex items-start gap-2.5 py-2">
            <span className="w-[68px] shrink-0 pt-0.5 text-[13px] font-bold text-fuchsia-800">Stay</span>
            <BedDouble className="mt-0.5 h-[18px] w-[18px] shrink-0 text-fuchsia-800" strokeWidth={1.9} />
            <span className="min-w-0 flex-1 truncate text-[15px] text-neutral-900">{stay.name}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Morning / Afternoon / Evening, or a clock time. */
function TimePicker({ value, onPick, onClose }: { value: string | null; onPick: (t: string) => void; onClose: () => void }) {
  const [text, setText] = useState(value && /^\d\d:\d\d$/.test(value) ? shortTime(value) : "");
  const [bad, setBad] = useState(false);
  const set = () => {
    const t = parseClock(text);
    if (t) onPick(t);
    else setBad(true);
  };
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden />
      <div role="dialog" aria-label="Time" className="absolute left-0 top-full z-40 -mt-1 w-[290px] rounded-2xl bg-white p-3 shadow-[0_12px_32px_rgba(80,50,35,0.2)] ring-1 ring-black/5">
        <div className="flex gap-1.5">
          {(["morning", "afternoon", "night"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onPick(s)}
              className={`h-9 rounded-full px-3.5 text-[14px] font-semibold ${
                value === s ? "bg-neutral-900 text-white" : "border border-neutral-200 text-neutral-900"
              }`}
            >
              {SLOT_LABEL[s]}
            </button>
          ))}
        </div>
        <div className={`mt-2.5 flex items-center gap-2 rounded-xl border px-2.5 py-2 ${bad ? "border-rose-400" : "border-neutral-200"}`}>
          <Clock className="h-4 w-4 shrink-0 text-neutral-500" />
          <input
            value={text}
            aria-label="Exact time"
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
      </div>
    </>
  );
}
