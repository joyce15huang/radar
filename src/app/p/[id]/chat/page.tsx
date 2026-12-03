import { notFound, redirect } from "next/navigation";
import { getActor } from "@/lib/actor";
import { getPostThread } from "@/app/open-post-actions";
import { PostChatRoom } from "@/components/chat/PostChatRoom";

/** A private thread about an open post, full screen. The poster picks who with ?with=. */
export default async function PostChatPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ with?: string; from?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const actor = await getActor();
  if (!actor) redirect(`/login?next=/p/${id}/chat`);
  const view = await getPostThread(id, sp.with ?? null);
  if (!view) notFound();
  return <PostChatRoom initial={view} backHref={sp.from === "chats" ? "/chats" : `/p/${id}`} />;
}
