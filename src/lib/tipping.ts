// Server-only: the "on at N by <date>" tipping point. Checked whenever someone
// says In and whenever the plan is read, so no background job is needed.
import type { createAdminClient } from "@/lib/supabase/admin";
import { capInfo } from "@/lib/capacity";
import { notify } from "@/lib/push";

type Admin = ReturnType<typeof createAdminClient>;

export interface Tipping {
  goal: number | null;
  decideBy: string | null;
  lockedAt: string | null;
  lapsedAt: string | null;
  /** In right now, host included. */
  inCount: number;
}

export const NEEDS_0056 = "Goals need database migration 0056 — run it in Supabase, then try again.";

/** The plan's goal and where it stands; locks or lapses it first if it's due. null before 0056. */
export async function checkTipping(admin: Admin, eventId: string): Promise<Tipping | null> {
  const { data: ev, error } = await admin
    .from("events")
    .select("title, event_time, creator_id, goal_count, decide_by, locked_at, lapsed_at")
    .eq("id", eventId)
    .maybeSingle();
  if (error || !ev) return null;
  const goal = (ev.goal_count as number | null) ?? null;
  const t: Tipping = {
    goal,
    decideBy: (ev.decide_by as string | null) ?? null,
    lockedAt: (ev.locked_at as string | null) ?? null,
    lapsedAt: (ev.lapsed_at as string | null) ?? null,
    inCount: 0,
  };
  // No goal: nothing to count or check (saves a query on every plan page).
  if (!goal) return t;
  const info = await capInfo(admin, eventId);
  t.inCount = info.going;
  if (t.lockedAt) return t;

  if (t.inCount >= goal) {
    const now = new Date().toISOString();
    // Only the first caller to flip it sends "It's on!".
    const { data: flipped } = await admin
      .from("events")
      .update({ locked_at: now, lapsed_at: null })
      .eq("id", eventId)
      .is("locked_at", null)
      .select("id");
    t.lockedAt = now;
    t.lapsedAt = null;
    if (flipped?.length) await sendItsOn(admin, eventId, ev.title as string, (ev.event_time as string) ?? "", ev.creator_id as string, t.inCount);
    return t;
  }

  if (t.decideBy && !t.lapsedAt && Date.parse(t.decideBy) < Date.now()) {
    const now = new Date().toISOString();
    await admin.from("events").update({ lapsed_at: now }).eq("id", eventId).is("locked_at", null);
    t.lapsedAt = now;
  }
  return t;
}

/** Everyone who's In gets one "It's on!": a card on Today and a push. */
async function sendItsOn(admin: Admin, eventId: string, title: string, when: string, hostId: string, n: number) {
  const { data: rows } = await admin
    .from("cards")
    .select("user_id")
    .eq("event_id", eventId)
    .eq("type", "social_invite")
    .eq("status", "accepted");
  const ids = [...new Set([hostId, ...(rows ?? []).map((r) => r.user_id as string)])];
  const content: Record<string, string> = {
    eventTitle: title || "Plan",
    eventTime: when,
    changeSummary: "It's on!",
    itsOn: "true",
  };
  await admin.from("cards").insert(
    ids.map((uid) => ({
      user_id: uid,
      sender_id: hostId,
      type: "event_update",
      title: title || "Plan",
      content,
      status: "pending",
      event_id: eventId,
    })),
  );
  notify(ids, {
    title: `It's on: ${title || "your plan"}`,
    body: `${n} people are in${when && when !== "Voting on a time" ? ` · ${when}` : ""}`,
    url: `/event/${eventId}?on=1`,
    tag: `on-${eventId}`,
  });
}
