"use client";

import { useState } from "react";
import { Check, Loader2, Share } from "lucide-react";
import { getInviteLink } from "@/app/invite-link-actions";

/**
 * Quick share for a plan: its invite link (so friends not on it yet can join),
 * through the phone's share sheet, or copied. Falls back to the page's own link
 * when you can't invite others to it.
 */
export function ShareButton({ eventId, title }: { eventId: string; title: string }) {
  const [state, setState] = useState<"idle" | "busy" | "copied">("idle");

  async function share() {
    if (state === "busy") return;
    setState("busy");
    let url = `${window.location.origin}/event/${eventId}`;
    try {
      const r = await getInviteLink(eventId);
      if (r.ok && r.url) url = r.url;
    } catch {}
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        setState("idle");
      } else {
        await navigator.clipboard.writeText(url);
        setState("copied");
        window.setTimeout(() => setState("idle"), 1800);
      }
    } catch {
      setState("idle"); // share sheet dismissed
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      aria-label={state === "copied" ? "Link copied" : "Share"}
      className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-900 transition hover:bg-neutral-100"
    >
      {state === "busy" ? (
        <Loader2 className="h-[17px] w-[17px] animate-spin" />
      ) : state === "copied" ? (
        <Check className="h-[17px] w-[17px] text-emerald-700" />
      ) : (
        <Share className="h-[17px] w-[17px]" />
      )}
    </button>
  );
}
