"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { updateCardStatus } from "@/app/feed-actions";
import { cancelEvent } from "@/app/event-actions";

/**
 * The host's ⋯ beside Edit. Holds Cancel plan (guests on it → cancels for
 * everyone; just you → takes it off your calendar), with a confirm step.
 */
export function PlanMenu({
  cardId,
  eventId,
  hasGuests = false,
  canDelete = true,
  onEdit,
  editHref,
}: {
  cardId?: string;
  eventId: string;
  hasGuests?: boolean;
  /** The host: Delete / Cancel plan. */
  canDelete?: boolean;
  /** Edit lives here too: a handler (trip page) or a link (plan page). */
  onEdit?: () => void;
  editHref?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Hosting: removing the plan deletes it (cancels it for everyone when there are guests).
  const label = hasGuests ? "Cancel plan" : "Delete plan";

  function close() {
    if (busy) return;
    setOpen(false);
    setConfirming(false);
    setError(null);
  }

  async function run() {
    setBusy(true);
    setError(null);
    if (hasGuests) {
      const res = await cancelEvent(eventId);
      if (!res.ok) {
        setBusy(false);
        setError(res.error ?? "Couldn't cancel the plan.");
        return;
      }
    } else if (cardId) {
      await updateCardStatus(cardId, "dismissed");
    }
    router.push("/calendar");
    router.refresh();
  }

  return (
    <div className="relative">
      <button
        type="button"
        aria-label="More"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-900 transition hover:bg-neutral-100"
      >
        <MoreHorizontal className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={close} aria-hidden />
          <div
            role="menu"
            className="absolute right-0 top-full z-40 mt-2 w-[230px] rounded-2xl bg-white p-1.5 shadow-[0_12px_32px_rgba(80,50,35,0.2)] ring-1 ring-black/5"
          >
            {confirming ? (
              <div className="space-y-2 p-2">
                <p className="text-[14px] font-semibold text-neutral-900">
                  {hasGuests ? "Cancel for everyone?" : "Delete this plan?"}
                </p>
                {error && <p className="text-[13px] font-medium text-rose-600">{error}</p>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={run}
                    disabled={busy}
                    className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-600 text-[13px] font-semibold text-white transition hover:bg-rose-700 disabled:opacity-60"
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {hasGuests ? "Cancel plan" : "Delete"}
                  </button>
                  <button
                    type="button"
                    onClick={close}
                    disabled={busy}
                    className="h-9 flex-1 rounded-xl bg-neutral-100 text-[13px] font-semibold text-neutral-800 transition hover:bg-neutral-200"
                  >
                    Keep
                  </button>
                </div>
              </div>
            ) : (
              <>
                {editHref ? (
                  <Link
                    href={editHref}
                    replace
                    scroll={false}
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold text-neutral-900 transition hover:bg-neutral-50"
                  >
                    <Pencil className="h-4 w-4" /> Edit
                  </Link>
                ) : onEdit ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      onEdit();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold text-neutral-900 transition hover:bg-neutral-50"
                  >
                    <Pencil className="h-4 w-4" /> Edit
                  </button>
                ) : null}
                {canDelete && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setConfirming(true)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-semibold text-rose-700 transition hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" /> {label}
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
