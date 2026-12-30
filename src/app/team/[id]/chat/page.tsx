import { notFound, redirect } from "next/navigation";
import { getActor } from "@/lib/actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { TeamChatRoom } from "@/components/chat/TeamChatRoom";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A group's chat, full screen (Chats → Groups). Members only. */
export default async function TeamChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) redirect(`/login?next=/team/${id}/chat`);
  if (!UUID_RE.test(id)) notFound();
  const admin = createAdminClient();
  const [{ data: me }, { data: team }, { count }] = await Promise.all([
    admin.from("team_members").select("role").eq("team_id", id).eq("member_id", actor.actorId).maybeSingle(),
    admin.from("teams").select("name").eq("id", id).maybeSingle(),
    admin.from("team_members").select("member_id", { count: "exact", head: true }).eq("team_id", id),
  ]);
  if (!me || !team) notFound();
  return <TeamChatRoom teamId={id} title={(team.name as string) ?? "Group"} subtitle={`Group · ${count ?? 0} ${count === 1 ? "member" : "members"}`} />;
}
