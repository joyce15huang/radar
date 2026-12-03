import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { getActor } from "@/lib/actor";
import { getOpenPost, markPostRead } from "@/app/open-post-actions";
import { OpenPostItem } from "@/components/open/OpenPostItem";
import { ConvertPanel, DeletePost } from "@/components/open/PostThreadBox";
import { ChevronRight, MessageCircle } from "lucide-react";

/** One open post. The poster sees who saved it and each private thread; anyone else, their thread with the poster. */
export default async function OpenPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) redirect(`/login?next=/p/${id}`);
  const data = await getOpenPost(id);
  if (!data) notFound();
  await markPostRead(id).catch(() => {});
  const { post, ended, threads } = data;
  const savers = threads.filter((t) => t.saved);

  return (
    <main className="min-h-dvh bg-linen">
      <div className="mx-auto max-w-xl px-5 pb-16 pt-3 sm:px-6">
        <div className="flex h-12 items-center border-b border-neutral-200">
          <Link href="/today" aria-label="Back to Today" className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full">
            <ChevronLeft className="h-6 w-6" strokeWidth={2.2} />
          </Link>
        </div>

        <OpenPostItem post={post} linkBody={false} divider={false} />
        {ended && <p className="pb-2 text-[13px] text-neutral-500">This post has ended.</p>}

        {post.mine ? (
          <>
            {!post.plan && !ended && <ConvertPanel postId={post.id} savers={savers.length} />}
            <section className="border-t border-neutral-200 pt-3">
              <h2 className="text-[13px] font-bold text-neutral-500">
                {savers.length} saved{threads.length > savers.length ? ` · ${threads.length - savers.length} wrote` : ""}
              </h2>
              {threads.length === 0 && <p className="py-3 text-[14px] text-neutral-500">Nobody yet. People who save or message show up here.</p>}
              <div className="divide-y divide-neutral-200">
                {threads.map((t) => {
                  const last = t.messages[t.messages.length - 1];
                  return (
                    <Link key={t.withId} href={`/p/${post.id}/chat?with=${t.withId}`} className="flex items-center gap-3 py-3">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-bold text-neutral-900">
                          {t.withName}
                          {t.saved && <span className="font-normal text-neutral-500"> · saved it</span>}
                        </span>
                        <span className="block truncate text-[14px] text-neutral-500">
                          {last ? `${last.mine ? "You: " : ""}${last.body || "📷 Photo"}` : "Say hi"}
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400" />
                    </Link>
                  );
                })}
              </div>
            </section>
            <div className="pt-6">
              <DeletePost postId={post.id} />
            </div>
          </>
        ) : (
          <section id="message" className="border-t border-neutral-200 pt-4">
            {!ended && (
              <Link
                href={`/p/${post.id}/chat`}
                className="flex items-center gap-3 rounded-[16px] bg-white px-4 py-3 shadow-[0_8px_24px_rgba(80,50,35,0.07)]"
              >
                <MessageCircle className="h-5 w-5 shrink-0 text-fuchsia-800" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold text-neutral-900">Message {post.authorName}</span>
                  <span className="block text-[13px] text-neutral-500">Only they see it</span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-neutral-400" />
              </Link>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
