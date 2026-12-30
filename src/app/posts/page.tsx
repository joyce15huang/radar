import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getActor } from "@/lib/actor";
import { ProfilePosts } from "@/components/ProfilePosts";
import { listPostsBy } from "@/app/open-post-actions";

/** Your Today posts (opened from "posts" on your profile, like Friends). */
export default async function PostsPage() {
  const actor = await getActor();
  if (!actor) redirect("/login?next=/posts");
  const posts = await listPostsBy(actor.actorId).catch(() => null);
  return (
    <main className="min-h-dvh bg-linen">
      <div className="mx-auto min-h-dvh max-w-xl px-4 pb-16 pt-3 sm:px-6 sm:pt-6">
        <div className="mb-2 flex h-12 items-center">
          <Link
            href="/me"
            aria-label="Back to Profile"
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-neutral-900 transition hover:bg-neutral-200/60"
          >
            <ChevronLeft className="h-6 w-6" strokeWidth={2.2} />
          </Link>
        </div>
        <h1 className="mb-5 text-[30px] font-bold leading-tight tracking-tight text-neutral-900">Posts</h1>
        {posts && posts.length > 0 ? (
          <ProfilePosts items={posts} heading={false} />
        ) : (
          <p className="text-[15px] text-neutral-500">Nothing posted yet.</p>
        )}
      </div>
    </main>
  );
}
