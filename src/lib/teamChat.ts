// Server-only helpers for a group's (team's) own chat. Used by the chat actions
// and by schedule changes, which post one quiet line into the chat.
import type { createAdminClient } from "@/lib/supabase/admin";
import { notify } from "@/lib/push";

type Admin = ReturnType<typeof createAdminClient>;

export const NEEDS_0057 = "Group chats need database migration 0057 — run it in Supabase, then try again.";

/** Everyone in the group (subs included: they read the chat too). */
export async function memberIds(admin: Admin, teamId: string): Promise<string[]> {
  const { data } = await admin.from("team_members").select("member_id").eq("team_id", teamId);
  return [...new Set((data ?? []).map((r) => r.member_id as string))];
}

/**
 * A system line in the group chat ("Added 10 games · Thursdays 7 PM",
 * "Schedule updated: Game 4 moves to 8 PM"). Members get one push, collapsed per
 * group. Quietly does nothing before migration 0057.
 */
export async function postSystem(
  admin: Admin,
  teamId: string,
  body: string,
  opts: { by?: string | null; push?: boolean; teamName?: string } = {},
): Promise<void> {
  const text = body.replace(/\s+/g, " ").trim().slice(0, 500);
  if (!text) return;
  const { error } = await admin.from("team_messages").insert({ team_id: teamId, author_id: opts.by ?? null, body: text, kind: "system" });
  if (error || !opts.push) return;
  const ids = (await memberIds(admin, teamId)).filter((id) => id !== opts.by);
  if (ids.length) notify(ids, { title: opts.teamName ?? "Your group", body: text, url: `/team/${teamId}/chat`, tag: `team-${teamId}` });
}
