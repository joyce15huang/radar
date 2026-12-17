"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import { tripAccess } from "@/lib/tripServer";
import { MAX_OPTIONS, MAX_QUESTION, splitOption, type Vote } from "@/lib/vote";
import { loadVotes } from "@/lib/voteServer";

export interface VoteResult {
  ok: boolean;
  error?: string;
  id?: string;
}

const NEEDS_0055 = "Votes need database migration 0055 — run it in Supabase, then try again.";
const missing = (e: { message?: string; code?: string } | null) =>
  !!e && (e.code === "42P01" || /event_votes|vote_options|vote_ballots/.test(e.message ?? "") && /does not exist|schema cache/.test(e.message ?? ""));

/** Signed in and on the plan (host or invited). */
async function gate(eventId: string) {
  const actor = await getActor();
  if (!actor) return { error: "Sign in first." } as const;
  const admin = createAdminClient();
  const acc = await tripAccess(admin, eventId, actor.actorId);
  if (!acc.ok) return { error: "You're not on this plan." } as const;
  return { admin, me: actor.actorId, isHost: acc.isHost } as const;
}

/** The vote, checked to belong to this plan. */
async function voteOf(admin: ReturnType<typeof createAdminClient>, eventId: string, voteId: string) {
  const { data, error } = await admin
    .from("event_votes")
    .select("id, created_by, picked_option")
    .eq("id", voteId)
    .eq("event_id", eventId)
    .maybeSingle();
  return { vote: data as { id: string; created_by: string; picked_option: string | null } | null, error };
}

/** A plan's votes, for its chat (read through /api/read). [] when you're not on the plan. */
export async function getVotes(eventId: string): Promise<Vote[]> {
  const g = await gate(eventId);
  if ("error" in g) return [];
  return loadVotes(g.admin, eventId);
}

const done = (eventId: string, id?: string): VoteResult => {
  revalidatePath(`/event/${eventId}`);
  return { ok: true, id };
};

/** Start a vote: a question and the first few options (free text or links). */
export async function createVote(input: { eventId: string; question: string; options: string[]; kind?: "text" | "when" }): Promise<VoteResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const question = (input.question ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_QUESTION);
  if (!question) return { ok: false, error: "Ask a question first." };
  const options = (input.options ?? []).map(splitOption).filter((o): o is NonNullable<typeof o> => !!o).slice(0, MAX_OPTIONS);
  const { data: v, error } = await g.admin
    .from("event_votes")
    .insert({ event_id: input.eventId, question, created_by: g.me, ...(input.kind === "when" ? { kind: "when" } : {}) })
    .select("id")
    .single();
  if (error || !v) return { ok: false, error: missing(error) ? NEEDS_0055 : error?.message ?? "Couldn't start the vote." };
  if (options.length) {
    const { error: oe } = await g.admin
      .from("vote_options")
      .insert(options.map((o) => ({ vote_id: v.id, label: o.label, url: o.url, created_by: g.me })));
    if (oe) return { ok: false, error: oe.message };
  }
  return done(input.eventId, v.id as string);
}

/** Anyone on the plan can add an option while the vote is open. */
export async function addVoteOption(input: { eventId: string; voteId: string; text: string }): Promise<VoteResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const o = splitOption(input.text);
  if (!o) return { ok: false, error: "Type an option." };
  const { vote, error } = await voteOf(g.admin, input.eventId, input.voteId);
  if (!vote) return { ok: false, error: missing(error) ? NEEDS_0055 : "That vote is gone." };
  if (vote.picked_option) return { ok: false, error: "This vote is already decided." };
  const { count } = await g.admin.from("vote_options").select("id", { count: "exact", head: true }).eq("vote_id", vote.id);
  if ((count ?? 0) >= MAX_OPTIONS) return { ok: false, error: `Up to ${MAX_OPTIONS} options.` };
  const { data, error: ie } = await g.admin
    .from("vote_options")
    .insert({ vote_id: vote.id, label: o.label, url: o.url, created_by: g.me })
    .select("id")
    .single();
  if (ie || !data) return { ok: false, error: ie?.message ?? "Couldn't add it." };
  // Adding an option counts as picking it.
  await g.admin.from("vote_ballots").upsert({ option_id: data.id, vote_id: vote.id, profile_id: g.me });
  return done(input.eventId, data.id as string);
}

/** Tap an option: pick it, or un-pick it. People can pick as many as work for them. */
export async function toggleBallot(input: { eventId: string; voteId: string; optionId: string }): Promise<VoteResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { vote, error } = await voteOf(g.admin, input.eventId, input.voteId);
  if (!vote) return { ok: false, error: missing(error) ? NEEDS_0055 : "That vote is gone." };
  if (vote.picked_option) return { ok: false, error: "This vote is already decided." };
  const { data: opt } = await g.admin.from("vote_options").select("id").eq("id", input.optionId).eq("vote_id", vote.id).maybeSingle();
  if (!opt) return { ok: false, error: "That option is gone." };
  const { data: had } = await g.admin
    .from("vote_ballots")
    .delete()
    .eq("option_id", opt.id)
    .eq("profile_id", g.me)
    .select("option_id");
  if (!had?.length) {
    const { error: ie } = await g.admin.from("vote_ballots").insert({ option_id: opt.id, vote_id: vote.id, profile_id: g.me });
    if (ie) return { ok: false, error: ie.message };
  }
  return done(input.eventId);
}

/** Remove an option: whoever added it, the vote's starter, or the host. */
export async function removeVoteOption(input: { eventId: string; voteId: string; optionId: string }): Promise<VoteResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { vote } = await voteOf(g.admin, input.eventId, input.voteId);
  if (!vote) return { ok: false, error: "That vote is gone." };
  const { data: opt } = await g.admin.from("vote_options").select("id, created_by").eq("id", input.optionId).eq("vote_id", vote.id).maybeSingle();
  if (!opt) return done(input.eventId);
  if (opt.created_by !== g.me && vote.created_by !== g.me && !g.isHost) return { ok: false, error: "Only whoever added it can remove it." };
  await g.admin.from("vote_options").delete().eq("id", opt.id);
  return done(input.eventId);
}

/** Lock one option in (or reopen with null). The vote's starter or the host. */
export async function pickVoteOption(input: { eventId: string; voteId: string; optionId: string | null }): Promise<VoteResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { vote } = await voteOf(g.admin, input.eventId, input.voteId);
  if (!vote) return { ok: false, error: "That vote is gone." };
  if (vote.created_by !== g.me && !g.isHost) return { ok: false, error: "Only the host or whoever started the vote can decide it." };
  if (input.optionId) {
    const { data: opt } = await g.admin.from("vote_options").select("id").eq("id", input.optionId).eq("vote_id", vote.id).maybeSingle();
    if (!opt) return { ok: false, error: "That option is gone." };
  }
  const { error } = await g.admin.from("event_votes").update({ picked_option: input.optionId }).eq("id", vote.id);
  if (error) return { ok: false, error: error.message };
  return done(input.eventId);
}

/** Delete a whole vote. The vote's starter or the host. */
export async function deleteVote(input: { eventId: string; voteId: string }): Promise<VoteResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { vote } = await voteOf(g.admin, input.eventId, input.voteId);
  if (!vote) return done(input.eventId);
  if (vote.created_by !== g.me && !g.isHost) return { ok: false, error: "Only the host or whoever started the vote can delete it." };
  await g.admin.from("event_votes").delete().eq("id", vote.id);
  return done(input.eventId);
}
