import { notFound, redirect } from "next/navigation";
import { getActor } from "@/lib/actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { getChat } from "@/app/comment-actions";
import { PlanChatRoom } from "@/components/chat/PlanChatRoom";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One chat, full screen: a plan's group chat, or (?with=) a private thread on it. */
export default async function ChatPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ with?: string }>;
}) {
  const { id } = await params;
  const peer = (await searchParams).with ?? null;
  const actor = await getActor();
  if (!actor) redirect(`/login?next=/chat/${id}`);
  if (!UUID_RE.test(id) || (peer && !UUID_RE.test(peer))) notFound();

  // getChat authorizes: null unless the caller is on the plan.
  const view = await getChat(id);
  if (!view) notFound();
  const thread = peer ? view.privateThreads.find((t) => t.otherId === peer) : null;
  if (peer && !thread) notFound();

  const admin = createAdminClient();
  const [{ data: ev }, { data: going }, { data: mine }, { count: onIt }] = await Promise.all([
    admin.from("events").select("title, event_time, creator_id").eq("id", id).maybeSingle(),
    admin.from("cards").select("user_id").eq("event_id", id).eq("type", "social_invite").eq("status", "accepted").limit(50),
    admin.from("cards").select("content").eq("event_id", id).eq("user_id", actor.actorId).eq("type", "social_invite").limit(1).maybeSingle(),
    admin.from("cards").select("id", { count: "exact", head: true }).eq("event_id", id).eq("type", "social_invite").neq("status", "dismissed"),
  ]);
  // Find a time: a group chat that isn't a plan yet.
  const draft = ((mine?.content ?? {}) as Record<string, unknown>).draft === "true";
  const goingIds = [...new Set([...(going ?? []).map((g) => g.user_id as string), ev?.creator_id as string].filter(Boolean))];
  const others = goingIds.filter((x) => x !== actor.actorId).slice(0, 2);
  const { data: profs } = others.length
    ? await admin.from("profiles").select("id, username, display_name").in("id", others)
    : { data: [] };
  const faces = (profs ?? []).map((p) => ({ id: p.id as string, name: (p.display_name as string) || (p.username as string) || "?" }));
  const title = (ev?.title as string) ?? "Plan";

  return (
    <PlanChatRoom
      eventId={id}
      peer={peer}
      title={thread ? thread.otherName : title}
      subtitle={
        thread
          ? `Private · ${title}`
          : draft
            ? `Group chat · ${onIt ?? goingIds.length} people · not a plan yet`
            : [`${goingIds.length} going`, ev?.event_time].filter(Boolean).join(" · ")
      }
      faces={thread ? [{ id: thread.otherId, name: thread.otherName }] : faces}
      me={actor.actorId}
      isHost={ev?.creator_id === actor.actorId}
      draft={draft}
    />
  );
}
