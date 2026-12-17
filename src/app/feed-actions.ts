"use server";

import { revalidatePath } from "next/cache";
import { serverTimeZone } from "@/lib/tz";
import { guardedParse } from "@/lib/parse/guarded";
import { formatWhen } from "@/lib/localDateTime";
import { getActor } from "@/lib/actor";
import type { CardStatus } from "@/lib/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { applyRsvp, promoteFromWaitlist, type RsvpResult } from "@/lib/capacity";
import { checkTipping } from "@/lib/tipping";
import { cancelEvent } from "@/app/event-actions";

/**
 * Persists a card interaction from the feed. RLS already restricts writes to the
 * owner; the explicit user_id match is belt-and-suspenders.
 */
export async function updateCardStatus(id: string, status: CardStatus): Promise<RsvpResult | undefined> {
  const actor = await getActor();
  if (!actor) return;

  // Saying Going / Can't go on a plan respects its guest limit + waitlist.
  if (status === "accepted" || status === "dismissed") {
    const admin = createAdminClient();
    const { data: card } = await admin.from("cards").select("type, user_id, event_id, content").eq("id", id).maybeSingle();
    if (card && card.user_id === actor.actorId && card.type === "social_invite" && card.event_id) {
      const content = (card.content ?? {}) as Record<string, string | null>;
      const { data: ev } = await admin.from("events").select("creator_id, canceled_at").eq("id", card.event_id).maybeSingle();
      const hosting = ev?.creator_id === actor.actorId;
      // The host taking their own plan off their calendar deletes the plan (for everyone).
      if (hosting && status === "dismissed") {
        const res = await cancelEvent(card.event_id as string);
        if (res.ok) {
          // A Today post that became this plan stays up, just no longer linked to it.
          await admin.from("open_posts").update({ event_id: null }).eq("event_id", card.event_id);
        }
        revalidatePath("/calendar");
        revalidatePath("/today");
        return { state: "declined" };
      }
      // Undo right after: bring the plan back.
      if (hosting && status === "accepted" && ev?.canceled_at) {
        await admin.from("events").update({ canceled_at: null }).eq("id", card.event_id);
      }
      if (content.maybe) {
        const { maybe: _drop, ...rest } = content;
        void _drop;
        await admin.from("cards").update({ content: rest }).eq("id", id);
      }
      const res = await applyRsvp(admin, id, status === "accepted");
      // Saying In can tip the plan over its goal ("It's on!").
      if (status === "accepted" && res.state === "going") await checkTipping(admin, card.event_id as string);
      // Answering a team game clears any "Are you in?" nudge still on Today.
      if (content.teamId) {
        await admin
          .from("cards")
          .delete()
          .eq("event_id", card.event_id as string)
          .eq("user_id", actor.actorId)
          .eq("type", "event_update")
          .eq("status", "pending")
          .eq("content->>nudge", "true");
      }
      revalidatePath("/calendar");
      return res;
    }
  }

  await actor.supabase
    .from("cards")
    .update({ status })
    .eq("id", id)
    .eq("user_id", actor.actorId);
}

/**
 * "Maybe" on a plan you were asked to: still on your calendar (faded), not
 * counted as In. Saying Maybe after In gives your spot to the waitlist.
 */
export async function setMaybe(id: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const admin = createAdminClient();
  const { data: card } = await admin.from("cards").select("type, user_id, event_id, status, content").eq("id", id).maybeSingle();
  if (!card || card.user_id !== actor.actorId || card.type !== "social_invite") return { ok: false, error: "Couldn't find that plan." };
  const content = { ...((card.content ?? {}) as Record<string, string | null>) };
  delete content.waitlistedAt;
  const { error } = await admin.from("cards").update({ status: "pending", content: { ...content, maybe: "true" } }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  if (card.status === "accepted" && card.event_id) await promoteFromWaitlist(admin, card.event_id as string);
  revalidatePath("/calendar");
  if (card.event_id) revalidatePath(`/event/${card.event_id}`);
  return { ok: true };
}

export interface UpdateEventResult {
  ok: boolean;
  error?: string;
  /** Normalized human-friendly time string after re-parsing. */
  when?: string;
  /** Refreshed ISO start, or null if none could be resolved. */
  startsAt?: string | null;
}

/**
 * Edits one of the user's own event cards (an accepted invite or a schedule
 * entry). Re-parses the free-text date/time through the schedule parser so
 * `startsAt` (which drives sorting + the date chip) and the display label stay
 * consistent with how events are created. Only the caller's own row is touched;
 * this does not edit the shared event or other attendees' copies.
 */
export async function updateEventCard(input: {
  id: string;
  type: "social_invite" | "calendar_radar";
  title: string;
  whenText: string;
  startsAt?: string;
  hasTime?: boolean;
  location?: string;
  note?: string;
}): Promise<UpdateEventResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const { supabase, actorId } = actor;

  const title = input.title.trim();
  const whenText = input.whenText.trim();
  if (!title) return { ok: false, error: "Give it a title." };
  if (!whenText && !input.startsAt) return { ok: false, error: "Add a date or time." };

  const { data: existing, error: readErr } = await supabase
    .from("cards")
    .select("content")
    .eq("id", input.id)
    .eq("user_id", actorId)
    .maybeSingle();
  if (readErr) return { ok: false, error: readErr.message };
  if (!existing) return { ok: false, error: "Couldn't find that event." };

  const tz = await serverTimeZone();
  let when = whenText;
  let startsAt: string | null = null;
  if (input.startsAt) {
    // Exact date chosen on the calendar — no parsing; label derived from the ISO.
    startsAt = input.startsAt;
    when = formatWhen(input.startsAt, tz, !!input.hasTime);
  } else {
    try {
      const events = (await guardedWhen(actorId, whenText, tz));
      if (events[0]) {
        startsAt = events[0].startsAt ?? null;
        when = startsAt ? formatWhen(startsAt, tz, events[0].hasTime) : events[0].when || whenText;
      }
    } catch {
      // keep raw text, leave startsAt null
    }
  }

  const prev = (existing.content ?? {}) as Record<string, string | null>;
  const content: Record<string, string | null> = { ...prev };

  if (input.type === "social_invite") content.eventTime = when;
  else content.time = when;

  if (startsAt) content.startsAt = startsAt;
  else delete content.startsAt;

  const loc = input.location?.trim();
  if (loc) content.location = loc;
  else delete content.location;

  const note = input.note?.trim();
  if (input.type === "social_invite") {
    if (note) content.note = note;
    else delete content.note;
  } else {
    if (note) content.details = note;
    else delete content.details;
  }

  const { error } = await supabase
    .from("cards")
    .update({ title, content })
    .eq("id", input.id)
    .eq("user_id", actorId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/calendar");
  return { ok: true, when, startsAt };
}

/** A typed "when" → date, through the same screen and hourly limit as adding a plan. [] = keep the raw text. */
async function guardedWhen(userId: string, text: string, tz: string) {
  const r = await guardedParse(userId, text, { tz, multiple: false });
  return r.ok ? r.events : [];
}
