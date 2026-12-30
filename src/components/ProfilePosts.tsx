import type { FeedPost } from "@/lib/openPosts";
import { OpenPostItem } from "./open/OpenPostItem";

/** A profile's Today posts: what's coming up, then what's ended (faded). */
export function ProfilePosts({
  items,
  heading = true,
}: {
  items: { post: FeedPost; ended: boolean }[] | null;
  isOwner?: boolean;
  /** Off on the Posts page, which has its own title. */
  heading?: boolean;
}) {
  // Nothing posted yet: no empty section.
  if (!items || items.length === 0) return null;
  const live = items.filter((i) => !i.ended);
  const ended = items.filter((i) => i.ended);
  return (
    <section id="posts" className="mb-8 scroll-mt-4 space-y-2.5">
      {heading && (
        <h2 className="text-[18px] font-bold tracking-tight text-neutral-900">
          Posts <span className="text-[14px] font-medium text-neutral-500">{items.length}</span>
        </h2>
      )}
      <div className="rounded-[18px] bg-white px-4 shadow-[0_8px_24px_rgba(80,50,35,0.07)]">
        {live.map(({ post }, i) => (
          <OpenPostItem key={post.id} post={post} divider={i < live.length - 1 || ended.length > 0} />
        ))}
        {ended.length > 0 && (
          <>
            <p className="pb-1 pt-3 text-[12px] font-bold tracking-[0.06em] text-neutral-500">ENDED</p>
            <div className="opacity-60">
              {ended.map(({ post }, i) => (
                <OpenPostItem key={post.id} post={post} divider={i < ended.length - 1} />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
