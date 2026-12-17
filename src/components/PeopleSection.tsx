"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Search, Send, Users, X } from "lucide-react";
import { toggleReinvite } from "@/app/event-actions";
import { readApi } from "@/lib/readApi";
import type { Attendee, EventRoster } from "@/lib/roster";
import { GuestList, TONES } from "./GuestList";
import { InviteComposer } from "./InviteComposer";

const ROW = 8;

/**
 * The plan's Guests: two rows of faces (In, then Invited) like Partiful. Tap
 * to open the full list, with search.
 */
export function PeopleSection({
  eventId,
  eventTitle,
  canInvite,
  isHost = false,
  allowReinvite = false,
  editing = false,
  initialRoster,
}: {
  eventId: string;
  eventTitle: string;
  canInvite: boolean;
  isHost?: boolean;
  allowReinvite?: boolean;
  /** The page's Edit mode: the host's settings (who can invite) show only here. */
  editing?: boolean;
  /** Loaded with the page, so the faces show at once (refetched only after inviting). */
  initialRoster?: EventRoster | null;
}) {
  const router = useRouter();
  const [inviting, setInviting] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [rev, setRev] = useState(0);
  const [roster, setRoster] = useState<EventRoster | null | "loading">(initialRoster === undefined ? "loading" : initialRoster);
  const [reinvite, setReinvite] = useState(allowReinvite);
  const [savingReinvite, setSavingReinvite] = useState(false);

  useEffect(() => {
    if (initialRoster !== undefined && rev === 0) return;
    let live = true;
    readApi("getEventRoster", eventId)
      .then((r) => live && setRoster(r))
      .catch(() => live && setRoster(null));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, rev]);

  // Fresh guest list from the server (after an RSVP or invite refreshes the page).
  useEffect(() => {
    if (initialRoster !== undefined) setRoster(initialRoster);
  }, [initialRoster]);

  async function flipReinvite() {
    if (savingReinvite) return;
    const next = !reinvite;
    setReinvite(next);
    setSavingReinvite(true);
    const res = await toggleReinvite({ eventId, allow: next });
    setSavingReinvite(false);
    if (!res.ok) setReinvite(!next);
  }

  const r = roster === "loading" ? null : roster;
  const inList = r ? [...r.going] : [];
  // Not In yet: maybes first, then the waitlist, then no answer.
  const notYet = r
    ? [...r.invited.filter((a) => a.status === "maybe"), ...(r.waitlist ?? []), ...r.invited.filter((a) => a.status !== "maybe")]
    : [];
  const maybe = r?.maybeCount ?? 0;
  const inLabel = r?.capacity ? `${inList.length} of ${r.capacity} in` : `${inList.length} in`;

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-bold tracking-tight text-neutral-900">Guests</h2>
        {canInvite && (
          <button
            type="button"
            onClick={() => setInviting(true)}
            className="inline-flex h-[38px] items-center gap-1.5 rounded-xl bg-fuchsia-700 px-3.5 text-sm font-semibold text-white transition hover:bg-fuchsia-800"
          >
            <Send className="h-4 w-4" /> Invite
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-[18px] bg-white shadow-[0_8px_24px_rgba(80,50,35,0.07)]">
        {roster === "loading" ? (
          <div className="space-y-3 p-4" aria-hidden>
            {[0, 1].map((i) => (
              <div key={i} className="flex gap-1.5">
                {Array.from({ length: 5 }, (_, k) => (
                  <span key={k} className="h-9 w-9 animate-pulse rounded-full bg-neutral-200" />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="See all guests"
            className="block w-full space-y-3 px-4 py-3.5 text-left transition hover:bg-neutral-50"
          >
            <FaceRow label={inLabel} people={inList} />
            {notYet.length > 0 && <FaceRow label={`${notYet.length} invited${maybe ? ` · ${maybe} maybe` : ""}`} people={notYet} faded />}
          </button>
        )}
        {isHost && editing && (
          <button
            type="button"
            role="switch"
            aria-checked={reinvite}
            onClick={flipReinvite}
            className="flex w-full items-center gap-3 border-t border-neutral-100 px-4 py-3 text-left transition hover:bg-neutral-50"
          >
            <Users className="h-[17px] w-[17px] shrink-0 text-neutral-500" />
            <span className="flex-1 text-[14px] font-medium text-neutral-700">Guests can invite others</span>
            <span className={`relative h-[26px] w-11 shrink-0 rounded-full transition-colors ${reinvite ? "bg-neutral-900" : "bg-neutral-300"}`}>
              <span className={`absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all ${reinvite ? "left-[21px]" : "left-[3px]"}`} />
            </span>
          </button>
        )}
      </div>

      {open && r && (
        <div role="dialog" aria-label="Guests" className="fixed inset-0 z-50 flex flex-col bg-linen">
          <div className="mx-auto flex w-full max-w-xl items-center gap-2 px-4 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))]">
            <h2 className="flex-1 text-[20px] font-bold text-neutral-900">
              Guests{" "}
              <span className="text-[15px] font-medium text-neutral-500">
                {inLabel}
                {maybe ? ` · ${maybe} maybe` : ""}
              </span>
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => {
                setOpen(false);
                setQuery("");
              }}
              className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-200/60"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mx-auto w-full max-w-xl px-4 pb-3">
            <label className="flex h-11 items-center gap-2 rounded-xl bg-white px-3 shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
              <Search className="h-4 w-4 shrink-0 text-neutral-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search guests"
                className="min-w-0 flex-1 bg-transparent text-[15px] text-neutral-900 outline-none"
              />
            </label>
          </div>
          <div className="mx-auto w-full max-w-xl flex-1 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <div className="overflow-hidden rounded-[18px] bg-white shadow-[0_8px_24px_rgba(80,50,35,0.07)]">
              <GuestList eventId={eventId} roster={r} query={query} />
            </div>
          </div>
        </div>
      )}

      {inviting && (
        <InviteComposer
          eventTitle={eventTitle}
          target={{ kind: "event", eventId }}
          onClose={() => {
            setInviting(false);
            setRev((n) => n + 1);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}

/** One row of faces with a label: "4 in", "3 invited · 1 maybe". */
function FaceRow({ label, people, faded = false }: { label: string; people: Attendee[]; faded?: boolean }) {
  const shown = people.slice(0, ROW);
  const more = people.length - shown.length;
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <span className={`text-[13px] font-semibold ${faded ? "text-neutral-500" : "text-neutral-900"}`}>{label}</span>
        <ChevronRight className="h-4 w-4 text-neutral-300" />
      </div>
      <div className="flex items-center">
        {shown.map((p, i) => {
          const name = (p.displayName || p.name).replace(/^@/, "");
          return (
            <span
              key={p.id}
              title={p.displayName || p.name}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[14px] font-bold uppercase ring-2 ${
                p.status === "maybe" ? "ring-amber-300" : "ring-white"
              } ${TONES[i % TONES.length]} ${i ? "-ml-1.5" : ""} ${faded && p.status !== "maybe" ? "opacity-55" : ""}`}
            >
              {name.slice(0, 1)}
            </span>
          );
        })}
        {more > 0 && (
          <span className="-ml-1.5 flex h-9 min-w-9 items-center justify-center rounded-full bg-neutral-100 px-2 text-[12px] font-bold text-neutral-700 ring-2 ring-white">
            +{more}
          </span>
        )}
      </div>
    </div>
  );
}
