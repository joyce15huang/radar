"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import { notify } from "@/lib/push";
import { ownImagePath } from "@/lib/chat";
import { publicImageUrl } from "@/lib/storage";
import { canManage, type TeamAnswer, type TeamRole } from "@/lib/teams";
import { memberIds, NEEDS_0057 } from "@/lib/teamChat";

type Admin = ReturnType<typeof createAdminClient>;

export interface TeamChatMessage {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  imageUrl: string | null;
  createdAt: string;
  isMine: boolean;
  kind: "text" | "announcement" | "system";
}

/** A coming game or practice, shown in the chat as a card you can answer. */
export interface TeamChatGame {
  id: string;
  title: string;
  kind: "game" | "practice";
  startsAt: string;
  allDay: boolean;
  location: string | null;
  /** Your own invite card (to answer In / Maybe / Out); null if you're a sub not asked yet. */
  cardId: string | null;
  myAnswer: TeamAnswer;
  inCount: number;
  maybeCount: number;
  minPlayers: number | null;
  /** Where it sits in the chat: about a week before it happens (or when it was added, if later). */
  showAt: string;
}

export interface TeamChatView {
  teamId: string;
  name: string;
  myRole: TeamRole;
  canAnnounce: boolean;
  messages: TeamChatMessage[];
  announcement: TeamChatMessage | null;
  games: TeamChatGame[];
}

export interface TeamChatRow {
  teamId: string;
  name: string;
  last: { author: string; body: string; at: string } | null;
  unread: number;
  members: number;
  next: { title: string; startsAt: string } | null;
}

const WEEK = 7 * 86_400_000;

async function access(admin: Admin, teamId: string, me: string): Promise<TeamRole | null> {
  const { data } = await admin.from("team_members").select("role").eq("team_id", teamId).eq("member_id", me).maybeSingle();
  return ((data?.role as TeamRole | undefined) ?? null) as TeamRole | null;
}

async function names(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids)].filter(Boolean);
  if (!uniq.length) return new Map();
  const { data } = await admin.from("profiles").select("id, username, display_name").in("id", uniq);
  return new Map((data ?? []).map((p) => [p.id as string, ((p.display_name as string) || (p.username ? `@${p.username}` : "")) || "Someone"]));
}

/** The group chat: messages, the pinned announcement, and the coming games to answer. Marks it read. */
export async function getTeamChat(teamId: string): Promise<TeamChatView | null> {
  const actor = await getActor();
  if (!actor) return null;
  const me = actor.actorId;
  const admin = createAdminClient();
  const role = await access(admin, teamId, me);
  if (!role) return null;

  const now = Date.now();
  const [{ data: team }, { data: rows, error }, { data: evs }] = await Promise.all([
    admin.from("teams").select("name, min_players").eq("id", teamId).maybeSingle(),
    admin
      .from("team_messages")
      .select("id, author_id, body, image_path, kind, created_at")
      .eq("team_id", teamId)
      .order("created_at", { ascending: false })
      .limit(200),
    admin
      .from("events")
      .select("id, title, kind, starts_at, all_day, location, created_at")
      .eq("team_id", teamId)
      .is("canceled_at", null)
      .gte("starts_at", new Date(now - 3 * 3_600_000).toISOString())
      .lte("starts_at", new Date(now + 3 * WEEK).toISOString())
      .order("starts_at")
      .limit(8),
  ]);
  if (error) return null;
  const msgs = (rows ?? []).reverse();
  const who = await names(admin, msgs.map((m) => m.author_id as string));
  const messages: TeamChatMessage[] = msgs.map((m) => ({
    id: m.id as string,
    authorId: (m.author_id as string) ?? "",
    authorName: m.author_id ? who.get(m.author_id as string) ?? "Someone" : "Paika",
    body: m.body as string,
    imageUrl: publicImageUrl(m.image_path as string | null),
    createdAt: m.created_at as string,
    isMine: m.author_id === me,
    kind: (m.kind as TeamChatMessage["kind"]) ?? "text",
  }));

  // Coming games: your card + everyone's answers.
  const ids = (evs ?? []).map((e) => e.id as string);
  const { data: cards } = ids.length
    ? await admin.from("cards").select("id, event_id, user_id, status, content").in("event_id", ids).eq("type", "social_invite")
    : { data: [] };
  const games: TeamChatGame[] = (evs ?? []).map((e) => {
    const mine = (cards ?? []).filter((c) => c.event_id === e.id);
    const answer = (c: { status: string; content: unknown }): TeamAnswer =>
      c.status === "accepted"
        ? "in"
        : c.status === "dismissed"
          ? "out"
          : ((c.content ?? {}) as Record<string, unknown>).maybe === "true"
            ? "maybe"
            : "none";
    const myCard = mine.find((c) => c.user_id === me);
    const start = Date.parse(e.starts_at as string);
    const added = Date.parse(e.created_at as string);
    return {
      id: e.id as string,
      title: (e.title as string) || "Game",
      kind: e.kind === "practice" ? "practice" : "game",
      startsAt: e.starts_at as string,
      allDay: !!e.all_day,
      location: (e.location as string | null) ?? null,
      cardId: (myCard?.id as string | undefined) ?? null,
      myAnswer: myCard ? answer(myCard as { status: string; content: unknown }) : "none",
      inCount: mine.filter((c) => c.status === "accepted").length,
      maybeCount: mine.filter((c) => answer(c as { status: string; content: unknown }) === "maybe").length,
      minPlayers: (team?.min_players as number | null) ?? null,
      showAt: new Date(Math.min(now, Math.max(added, start - WEEK))).toISOString(),
    };
  });

  await admin.from("team_chat_reads").upsert({ team_id: teamId, profile_id: me, read_at: new Date().toISOString() });

  const announcement = [...messages].reverse().find((m) => m.kind === "announcement") ?? null;
  return {
    teamId,
    name: (team?.name as string) ?? "Group",
    myRole: role,
    canAnnounce: canManage(role),
    messages: messages.filter((m) => m.kind !== "announcement" || m.id === announcement?.id),
    announcement,
    games,
  };
}

/** Send to the group chat. Captains can send it as an announcement (pinned, and pushed to everyone). */
export async function postTeamMessage(
  teamId: string,
  body: string,
  opts: { imagePath?: string | null; announce?: boolean } = {},
): Promise<{ ok: boolean; error?: string }> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const me = actor.actorId;
  const admin = createAdminClient();
  const role = await access(admin, teamId, me);
  if (!role) return { ok: false, error: "You're not in this group." };
  const clean = (body ?? "").trim().slice(0, 2000);
  const image = opts.imagePath && !opts.announce && ownImagePath(opts.imagePath, actor.userId) ? opts.imagePath : null;
  if (!clean && !image) return { ok: false, error: "Write something first." };
  if (opts.announce && !canManage(role)) return { ok: false, error: "Only captains can announce." };

  const { error } = await admin
    .from("team_messages")
    .insert({ team_id: teamId, author_id: me, body: clean, kind: opts.announce ? "announcement" : "text", ...(image ? { image_path: image } : {}) });
  if (error) return { ok: false, error: /team_messages/.test(error.message) ? NEEDS_0057 : error.message };

  const [{ data: team }, ids] = await Promise.all([admin.from("teams").select("name").eq("id", teamId).maybeSingle(), memberIds(admin, teamId)]);
  const myName = actor.activeProfile.username ? `@${actor.activeProfile.username}` : actor.activeProfile.displayName ?? "Someone";
  const to = ids.filter((id) => id !== me);
  if (to.length)
    notify(to, {
      title: opts.announce ? `📣 ${(team?.name as string) ?? "Your group"}` : ((team?.name as string) ?? "Your group"),
      body: `${myName}: ${clean || "📷 Photo"}`,
      url: `/team/${teamId}/chat`,
      // One notification per group: new messages replace the last one.
      tag: `team-${teamId}`,
    });
  await admin.from("team_chat_reads").upsert({ team_id: teamId, profile_id: me, read_at: new Date().toISOString() });
  revalidatePath("/chats");
  return { ok: true };
}

/** Delete your own message (captains can delete any). */
export async function deleteTeamMessage(id: string): Promise<{ ok: boolean }> {
  const actor = await getActor();
  if (!actor) return { ok: false };
  const admin = createAdminClient();
  const { data: m } = await admin.from("team_messages").select("team_id, author_id").eq("id", id).maybeSingle();
  if (!m) return { ok: true };
  const role = await access(admin, m.team_id as string, actor.actorId);
  if (m.author_id !== actor.actorId && !canManage(role)) return { ok: false };
  await admin.from("team_messages").delete().eq("id", id);
  return { ok: true };
}

/** Your groups for the Chats tab: last message, unread count, next game. [] before 0043/0057. */
export async function listGroupChats(): Promise<TeamChatRow[]> {
  const actor = await getActor();
  if (!actor) return [];
  const me = actor.actorId;
  const admin = createAdminClient();
  const { data: mem } = await admin.from("team_members").select("team_id").eq("member_id", me);
  const teamIds = [...new Set((mem ?? []).map((r) => r.team_id as string))];
  if (!teamIds.length) return [];
  const now = new Date().toISOString();
  const [{ data: teams }, { data: msgs }, { data: reads }, { data: members }, { data: next }] = await Promise.all([
    admin.from("teams").select("id, name").in("id", teamIds),
    admin
      .from("team_messages")
      .select("team_id, author_id, body, kind, created_at")
      .in("team_id", teamIds)
      .order("created_at", { ascending: false })
      .limit(400),
    admin.from("team_chat_reads").select("team_id, read_at").eq("profile_id", me).in("team_id", teamIds),
    admin.from("team_members").select("team_id").in("team_id", teamIds),
    admin
      .from("events")
      .select("team_id, title, starts_at")
      .in("team_id", teamIds)
      .is("canceled_at", null)
      .gte("starts_at", now)
      .order("starts_at")
      .limit(60),
  ]);
  const who = await names(admin, (msgs ?? []).map((m) => m.author_id as string).filter(Boolean));
  const readAt = new Map((reads ?? []).map((r) => [r.team_id as string, r.read_at as string]));
  return (teams ?? [])
    .map((t) => {
      const id = t.id as string;
      const mine = (msgs ?? []).filter((m) => m.team_id === id);
      const last = mine[0];
      const seen = readAt.get(id);
      const unread = mine.filter((m) => m.author_id !== me && (!seen || (m.created_at as string) > seen)).length;
      const n = (next ?? []).find((e) => e.team_id === id);
      return {
        teamId: id,
        name: (t.name as string) ?? "Group",
        last: last
          ? {
              author: last.author_id === me ? "You" : last.author_id ? who.get(last.author_id as string) ?? "Someone" : "",
              body: last.body as string,
              at: last.created_at as string,
            }
          : null,
        unread,
        members: (members ?? []).filter((m) => m.team_id === id).length,
        next: n ? { title: n.title as string, startsAt: n.starts_at as string } : null,
      };
    })
    .sort((a, b) => (b.last?.at ?? "").localeCompare(a.last?.at ?? ""));
}
