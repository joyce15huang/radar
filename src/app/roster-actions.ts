"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import type { Attendee, EventRoster } from "@/lib/roster";

/** Prettify an email local-part: "ada.lovelace" → "Ada Lovelace". */
function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  return (
    local
      .split(/[._-]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ") || email
  );
}

/**
 * The guest list for one shared event: who's going, who's still just invited.
 *
 * Cards are owner-only under RLS, so the roster is read with the service role —
 * but ONLY after confirming the caller is themselves on the event's guest list.
 * A user can therefore only ever see the roster of an event they belong to.
 * Declined (dismissed) guests are omitted. Returns null when the caller isn't an
 * attendee or nobody is on the list yet.
 */
export async function getEventRoster(eventId: string): Promise<EventRoster | null> {
  if (!eventId) return null;

  const actor = await getActor();
  if (!actor) return null;
  const actorId = actor.actorId;

  const admin = createAdminClient();

  // Authorize: the caller must hold a card for this event.
  const { data: mine } = await admin
    .from("cards")
    .select("id")
    .eq("event_id", eventId)
    .eq("user_id", actorId)
    .limit(1);
  if (!mine || mine.length === 0) return null;

  const { data: ev } = await admin
    .from("events")
    .select("creator_id, fee_cents")
    .eq("id", eventId)
    .maybeSingle();
  const hostId = (ev?.creator_id as string | undefined) ?? undefined;
  const hasFee = ((ev?.fee_cents as number | null) ?? 0) > 0;

  const { data: cardRows } = await admin
    .from("cards")
    .select("user_id, status, content")
    .eq("event_id", eventId)
    .eq("type", "social_invite");
  const rows = cardRows ?? [];

  const ids = Array.from(new Set(rows.map((r) => r.user_id as string)));
  const nameById = new Map<string, string>();
  const extraById = new Map<string, { instagram?: string; displayName?: string }>();
  if (ids.length > 0) {
    const { data: profs } = await admin
      .from("profiles")
      .select("id, username, email, display_name, links")
      .in("id", ids);
    for (const p of profs ?? []) {
      const username = (p.username as string) || "";
      const email = (p.email as string) || "";
      nameById.set(p.id as string, username ? `@${username}` : nameFromEmail(email));
      const links = (p.links ?? {}) as { instagram?: string };
      extraById.set(p.id as string, {
        instagram: links.instagram?.replace(/^@/, "") || undefined,
        displayName: (p.display_name as string) || undefined,
      });
    }
  }

  const going: Attendee[] = [];
  const invited: Attendee[] = [];
  const declined: Attendee[] = [];
  const waitlist: Attendee[] = [];
  const waitAt = new Map<string, string>();
  const seen = new Set<string>();
  let paidCount = 0;
  for (const r of rows) {
    const uid = r.user_id as string;
    if (seen.has(uid)) continue;
    seen.add(uid);
    const name = nameById.get(uid) ?? "Someone";
    const isHost = !!hostId && uid === hostId;
    const content = (r.content ?? {}) as Record<string, string | null>;
    const feePaid = content.feePaid === "true";
    if (feePaid) paidCount += 1;
    const extra = extraById.get(uid) ?? {};
    if (r.status === "accepted") going.push({ id: uid, name, status: "going", isHost, feePaid, ...extra });
    else if (r.status === "pending" && content.waitlistedAt) {
      waitAt.set(uid, content.waitlistedAt);
      waitlist.push({ id: uid, name, status: "waitlist", isHost, feePaid, ...extra });
    } else if (r.status === "pending")
      invited.push({ id: uid, name, status: content.maybe === "true" ? "maybe" : "invited", isHost, feePaid, ...extra });
    else if (r.status === "dismissed") declined.push({ id: uid, name, status: "declined", isHost, feePaid, ...extra });
  }

  going.sort((a, b) => Number(b.isHost) - Number(a.isHost) || a.name.localeCompare(b.name));
  // Maybes first: they've answered.
  invited.sort((a, b) => Number(b.status === "maybe") - Number(a.status === "maybe") || a.name.localeCompare(b.name));
  waitlist.sort((a, b) => (waitAt.get(a.id) ?? "").localeCompare(waitAt.get(b.id) ?? ""));
  waitlist.forEach((a, i) => (a.position = i + 1));

  if (going.length === 0 && invited.length === 0 && waitlist.length === 0) return null;

  // Guest limit (absent until migration 0041 runs).
  let capacity: number | null = null;
  const { data: capRow, error: capErr } = await admin.from("events").select("capacity").eq("id", eventId).maybeSingle();
  if (!capErr) capacity = (capRow?.capacity as number | null) ?? null;

  return {
    going,
    invited,
    goingCount: going.length,
    invitedCount: invited.length,
    maybeCount: invited.filter((a) => a.status === "maybe").length,
    declined,
    waitlist,
    waitlistCount: waitlist.length,
    capacity,
    hasFee,
    paidCount,
  };
}
