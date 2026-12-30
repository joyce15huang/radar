import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getActor } from "@/lib/actor";
import { CreateTeamForm } from "@/components/team/CreateTeamForm";

/** New group: name it, then land in its chat. */
export default async function NewGroupPage() {
  const actor = await getActor();
  if (!actor) redirect("/login?next=/teams/new");
  return (
    <main className="min-h-dvh bg-linen">
      <div className="mx-auto min-h-dvh max-w-xl px-4 pb-16 pt-3 sm:px-6 sm:pt-6">
        <div className="mb-2 flex h-12 items-center">
          <Link
            href="/chats"
            aria-label="Back to Chats"
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-neutral-900 transition hover:bg-neutral-200/60"
          >
            <ChevronLeft className="h-6 w-6" strokeWidth={2.2} />
          </Link>
        </div>
        <CreateTeamForm firstTeam group />
      </div>
    </main>
  );
}
