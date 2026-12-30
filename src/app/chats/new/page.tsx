import { redirect } from "next/navigation";
import { getActor } from "@/lib/actor";
import { NewChat } from "@/components/chat/NewChat";

/** Start a group chat with friends (not a plan yet: vote in it, then make it an event or a trip). */
export default async function NewChatPage() {
  const actor = await getActor();
  if (!actor) redirect("/login?next=/chats/new");
  return (
    <main className="min-h-dvh bg-linen">
      <div className="mx-auto max-w-xl px-4 sm:px-6">
        <NewChat />
      </div>
    </main>
  );
}
