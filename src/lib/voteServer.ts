import type { createAdminClient } from "@/lib/supabase/admin";
import { namesFor } from "@/lib/tripServer";
import type { Vote } from "@/lib/vote";

type Admin = ReturnType<typeof createAdminClient>;

/** A plan's votes, newest first, with who picked what. [] before migration 0055 runs. */
export async function loadVotes(admin: Admin, eventId: string): Promise<Vote[]> {
  const q = (cols: string) => admin.from("event_votes").select(cols).eq("event_id", eventId).order("created_at", { ascending: false });
  let { data: rows, error } = await q("id, kind, question, created_by, closes_at, picked_option, created_at");
  // 0055 run before `kind` was added: read without it.
  if (error) ({ data: rows, error } = await q("id, question, created_by, closes_at, picked_option, created_at"));
  const votes = (rows ?? []) as unknown as Record<string, unknown>[];
  if (error || !votes.length) return [];
  const ids = votes.map((v) => v.id as string);
  const [{ data: opts }, { data: ballots }] = await Promise.all([
    admin.from("vote_options").select("id, vote_id, label, url, created_by, created_at").in("vote_id", ids).order("created_at"),
    admin.from("vote_ballots").select("option_id, vote_id, profile_id, created_at").in("vote_id", ids).order("created_at"),
  ]);
  const names = await namesFor(admin, [
    ...votes.map((v) => v.created_by as string),
    ...(ballots ?? []).map((b) => b.profile_id as string),
  ]);
  const out: Vote[] = votes.map((v) => {
    const mine = (ballots ?? []).filter((b) => b.vote_id === v.id);
    return {
      id: v.id as string,
      kind: v.kind === "when" ? "when" : "text",
      question: v.question as string,
      createdAt: (v.created_at as string) ?? new Date(0).toISOString(),
      by: v.created_by as string,
      byName: names.get(v.created_by as string) ?? "Someone",
      closesAt: (v.closes_at as string | null) ?? null,
      picked: (v.picked_option as string | null) ?? null,
      voted: new Set(mine.map((b) => b.profile_id as string)).size,
      options: (opts ?? [])
        .filter((o) => o.vote_id === v.id)
        .map((o) => ({
          id: o.id as string,
          label: o.label as string,
          url: (o.url as string | null) ?? null,
          by: o.created_by as string,
          voters: mine
            .filter((b) => b.option_id === o.id)
            .map((b) => ({ id: b.profile_id as string, name: names.get(b.profile_id as string) ?? "Someone" })),
        })),
    };
  });
  // The plan's time vote comes first.
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "when" ? -1 : 1));
}
