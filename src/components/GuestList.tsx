"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AtSign, ChevronDown } from "lucide-react";
import { readApi } from "@/lib/readApi";
import type { Attendee, EventRoster } from "@/lib/roster";

export const TONES = [
  "bg-fuchsia-700 text-white",
  "bg-amber-500 text-neutral-900",
  "bg-sky-500 text-neutral-900",
  "bg-amber-300 text-neutral-900",
  "bg-violet-600 text-white",
];
const COLLAPSED = 5;

const STATUS: Record<Attendee["status"], { label: string; cls: string }> = {
  going: { label: "In", cls: "bg-sky-100 text-sky-800" },
  maybe: { label: "Maybe", cls: "bg-amber-100 text-amber-800" },
  invited: { label: "Invited", cls: "bg-neutral-100 text-neutral-600" },
  declined: { label: "Out", cls: "bg-transparent text-neutral-400" },
  waitlist: { label: "Waitlist", cls: "bg-violet-100 text-violet-800" },
};

/** The event's guest list: one tappable row per person with their status and IG handle. */
export function GuestList({
  eventId,
  onCounts,
  roster: given,
  query = "",
}: {
  eventId: string;
  /** Already loaded by the caller (skips the fetch). */
  roster?: EventRoster | null;
  /** Filter by name or handle (the full-list search). */
  query?: string;
  onCounts?: (going: number, invited: number, waitlist: number, capacity: number | null, maybe: number) => void;
}) {
  const [fetched, setRoster] = useState<EventRoster | null | "loading">("loading");
  const roster = given !== undefined ? given : fetched;
  const [all, setAll] = useState(given !== undefined);

  useEffect(() => {
    if (given !== undefined) return;
    let live = true;
    readApi("getEventRoster", eventId)
      .then((r) => {
        if (!live) return;
        setRoster(r);
        if (r) onCounts?.(r.goingCount, r.invitedCount - (r.maybeCount ?? 0), r.waitlistCount ?? 0, r.capacity ?? null, r.maybeCount ?? 0);
      })
      .catch(() => live && setRoster(null));
    return () => {
      live = false;
    };
  }, [eventId, onCounts, given]);

  if (roster === "loading") {
    return (
      <div className="space-y-3 p-4" aria-hidden>
        {[0, 1].map((i) => (
          <div key={i} className="flex items-center gap-3">
            <span className="h-[38px] w-[38px] animate-pulse rounded-full bg-neutral-200" />
            <span className="h-3 w-32 animate-pulse rounded bg-neutral-200" />
          </div>
        ))}
      </div>
    );
  }

  const q = query.trim().toLowerCase().replace(/^@/, "");
  const people = (roster ? [...roster.going, ...(roster.waitlist ?? []), ...roster.invited, ...roster.declined] : []).filter(
    (p) => !q || `${p.displayName ?? ""} ${p.name}`.toLowerCase().replace(/@/g, "").includes(q),
  );
  const visible = all ? people : people.slice(0, COLLAPSED);

  return (
    <div className="divide-y divide-neutral-100">
      {visible.map((p, i) => {
        const s = STATUS[p.status];
        const handle = p.name.startsWith("@") ? p.name : "";
        const title = p.displayName || p.name;

        return (
          <div key={p.id} className="flex items-center gap-3 py-3 pl-4 pr-3.5">
            <Link
              href={`/u/${p.id}`}
              className={`flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full text-[15px] font-bold uppercase ${TONES[i % TONES.length]} ${
                p.status === "declined" ? "opacity-50" : ""
              }`}
            >
              {title.replace(/^@/, "").slice(0, 1)}
            </Link>
            <div className="min-w-0 flex-1">
              <Link href={`/u/${p.id}`} className="block truncate text-[15px] font-semibold text-neutral-900 hover:underline">
                {title}
                {p.displayName && handle && <span className="font-medium text-neutral-500"> {handle}</span>}
              </Link>
              {p.instagram && (
                <a
                  href={`https://instagram.com/${p.instagram}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex max-w-full items-center gap-0.5 truncate text-[12px] font-medium text-neutral-500 hover:text-neutral-900"
                >
                  <AtSign className="h-3 w-3 shrink-0" />
                  {p.instagram}
                </a>
              )}
            </div>
            <span className={`inline-flex h-[26px] shrink-0 items-center rounded-lg px-2.5 text-[12px] font-bold ${s.cls}`}>
              {p.status === "waitlist" && p.position ? `Waitlist #${p.position}` : s.label}
            </span>
          </div>
        );
      })}

      {people.length > COLLAPSED && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          className="flex h-12 w-full items-center justify-between px-4 text-sm font-semibold text-neutral-700"
        >
          {all ? "Show fewer" : `See all ${people.length} guests`}
          <ChevronDown className={`h-4 w-4 text-neutral-400 transition ${all ? "rotate-180" : ""}`} />
        </button>
      )}

    </div>
  );
}

