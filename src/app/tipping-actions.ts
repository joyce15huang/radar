"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import { checkTipping, NEEDS_0056 } from "@/lib/tipping";

/** Host sets (or clears, goal null) "on at N by <date>". A new goal reopens a plan that lapsed. */
export async function setGoal(input: { eventId: string; goal: number | null; decideBy: string | null }): Promise<{ ok: boolean; error?: string }> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const admin = createAdminClient();
  const { data: ev } = await admin.from("events").select("creator_id").eq("id", input.eventId).maybeSingle();
  if (!ev || ev.creator_id !== actor.actorId) return { ok: false, error: "Only the host can set the goal." };
  const goal = input.goal === null ? null : Math.round(input.goal);
  if (goal !== null && (!Number.isFinite(goal) || goal < 2 || goal > 500)) return { ok: false, error: "Pick 2 or more." };
  const decideBy = input.decideBy && !Number.isNaN(Date.parse(input.decideBy)) ? new Date(input.decideBy).toISOString() : null;
  const { error } = await admin
    .from("events")
    .update({ goal_count: goal, decide_by: goal ? decideBy : null, lapsed_at: null })
    .eq("id", input.eventId);
  if (error) return { ok: false, error: /goal_count|decide_by|lapsed_at/.test(error.message) ? NEEDS_0056 : error.message };
  await checkTipping(admin, input.eventId);
  revalidatePath(`/event/${input.eventId}`);
  revalidatePath("/calendar");
  return { ok: true };
}
