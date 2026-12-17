// Server-only: plans still gathering answers, pinned at the top of Calendar.
import type { createAdminClient } from "@/lib/supabase/admin";
import type { DigestCardData } from "@/lib/types";
import { checkTipping } from "@/lib/tipping";

type Admin = ReturnType<typeof createAdminClient>;

export interface OpenAsk {
  eventId: string;
  cardId: string;
  title: string;
  /** "3 of 4 in · decide by Fri" / "When works? · 5 voted" / "4 in · from @ana". */
  line: string;
  /** Filled bar (goal plans): in / goal. */
  progress: { in: number; goal: number } | null;
  /** The viewer hasn't answered yet: In / Maybe right on the card. */
  unanswered: boolean;
  isHost: boolean;
  /** Where tapping goes: the plan, or (not a plan yet) its group chat. */
  href: string;
}

const MAX = 6;

export async function loadOpenAsks(
  admin: Admin,
  cards: DigestCardData[],
  me: string,
  tz: string,
  /** Find a time group chats (not plans yet): always pinned, open into the chat. */
  drafts: Set<string> = new Set(),
): Promise<OpenAsk[]> {
  const mine = cards.filter(
    (c): c is Extract<DigestCardData, { type: "social_invite" }> =>
      c.type === "social_invite" && !!c.eventId && !c.teamId && !c.broadcast,
  );
  if (!mine.length) return [];
  const ids = [...new Set(mine.map((c) => c.eventId as string))];

  // Goals (null before 0056) and undecided time votes ([] before 0055), all at once.
  const [{ data: evs, error: evErr }, { data: votes }, { data: inRows }] = await Promise.all([
    admin.from("events").select("id, creator_id, goal_count, locked_at, lapsed_at, is_trip").in("id", ids),
    admin.from("event_votes").select("id, event_id, kind, picked_option").in("event_id", ids).is("picked_option", null),
    admin.from("cards").select("event_id").in("event_id", ids).eq("type", "social_invite").eq("status", "accepted"),
  ]);
  const evById = new Map(((evErr ? [] : evs) ?? []).map((e) => [e.id as string, e]));
  const whenOpen = new Map<string, string>();
  for (const v of votes ?? []) if (v.kind === "when") whenOpen.set(v.event_id as string, v.id as string);
  const inCount = new Map<string, number>();
  for (const r of inRows ?? []) inCount.set(r.event_id as string, (inCount.get(r.event_id as string) ?? 0) + 1);

  // How many have voted on each open time vote.
  const whenIds = [...whenOpen.values()];
  const voters = new Map<string, Set<string>>();
  if (whenIds.length) {
    const { data: b } = await admin.from("vote_ballots").select("vote_id, profile_id").in("vote_id", whenIds);
    for (const r of b ?? []) {
      const s = voters.get(r.vote_id as string) ?? new Set<string>();
      s.add(r.profile_id as string);
      voters.set(r.vote_id as string, s);
    }
  }

  const out: OpenAsk[] = [];
  const seen = new Set<string>();
  for (const c of mine) {
    const eventId = c.eventId as string;
    if (seen.has(eventId)) continue;
    seen.add(eventId);
    const ev = evById.get(eventId);
    if (ev?.is_trip) continue;
    const isHost = ev?.creator_id === me;
    const draft = drafts.has(eventId);
    if (draft) {
      const whenIdD = whenOpen.get(eventId);
      const bits = ["Group chat"];
      if (whenIdD) bits.push(`When works? · ${voters.get(whenIdD)?.size ?? 0} voted`);
      if (!isHost) bits.push(`from ${c.hostName || c.senderName}`);
      out.push({ eventId, cardId: c.id, title: c.eventTitle, line: bits.join(" · "), progress: null, unanswered: false, isHost, href: `/chat/${eventId}` });
      if (out.length >= MAX) break;
      continue;
    }
    const unanswered = !isHost && c.status === "pending" && !c.maybe && !c.waitlisted;
    const goal = (ev?.goal_count as number | null) ?? null;
    const goalOpen = !!goal && !ev?.locked_at && !ev?.lapsed_at;
    const whenId = whenOpen.get(eventId);
    if (!goalOpen && !whenId && !unanswered) continue;

    let n = inCount.get(eventId) ?? 0;
    let progress: OpenAsk["progress"] = null;
    const bits: string[] = [];
    if (goalOpen) {
      // Brings it up to date: may lock ("It's on!") or lapse it now.
      const t = await checkTipping(admin, eventId);
      if (t?.lockedAt || t?.lapsedAt) {
        if (!whenId && !unanswered) continue;
      } else if (t?.goal) {
        n = t.inCount;
        progress = { in: n, goal: t.goal };
        bits.push(`${n} of ${t.goal} in`);
        if (t.decideBy)
          bits.push(`decide by ${new Date(t.decideBy).toLocaleDateString("en-US", { weekday: "short", timeZone: tz })}`);
      }
    }
    if (whenId) bits.push(`When works? · ${voters.get(whenId)?.size ?? 0} voted`);
    if (!bits.length) bits.push(`${n} in`);
    if (!isHost) bits.push(`from ${c.hostName || c.senderName}`);
    out.push({ eventId, cardId: c.id, title: c.eventTitle, line: bits.join(" · "), progress, unanswered, isHost, href: `/event/${eventId}` });
    if (out.length >= MAX) break;
  }
  // Ones waiting on the viewer first.
  return out.sort((a, b) => Number(b.unanswered) - Number(a.unanswered));
}
