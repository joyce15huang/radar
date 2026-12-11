import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import { loadTrip, tripAccess } from "@/lib/tripServer";
import { buildSchedule, postStats } from "@/lib/trip";
import { serverTimeZone } from "@/lib/tz";
import { dayInTz } from "@/lib/calendarSort";
import { PostBody } from "@/components/trip/PostBody";

const when = (iso: string) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(iso));

/** The trip's write-up, read like a blog post. */
export default async function TripItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) redirect("/login");
  const admin = createAdminClient();
  const acc = await tripAccess(admin, id, actor.actorId);
  if (!acc.ok || !acc.isTrip) notFound();
  const [{ data: ev }, trip, tz] = await Promise.all([
    admin.from("events").select("title, starts_at").eq("id", id).maybeSingle(),
    loadTrip(admin, id, acc.days, actor.actorId),
    serverTimeZone(),
  ]);
  const start = ev?.starts_at ? dayInTz(ev.starts_at as string, tz) : null;
  const { title, blocks } = trip.post;
  if (!blocks.length && !title) redirect(`/event/${id}/itinerary/edit`);
  const { minutes } = postStats(blocks);

  return (
    <main className="min-h-dvh bg-[#FFFCF8]">
      <article className="mx-auto max-w-xl px-4 pb-20 pt-3 sm:px-6">
        <div className="flex h-12 items-center justify-between">
          <Link
            href={`/event/${id}`}
            aria-label="Back to the trip"
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-neutral-900 hover:bg-neutral-200/60"
          >
            <ChevronLeft className="h-6 w-6" strokeWidth={2.2} />
          </Link>
          <Link href={`/event/${id}/itinerary/edit`} className="text-[15px] font-bold text-fuchsia-800">
            Edit
          </Link>
        </div>
        <p className="mt-3 text-[12px] font-bold uppercase tracking-[0.06em] text-fuchsia-800">
          {(ev?.title as string | undefined) ?? "Trip"} · Itinerary
        </p>
        <h1 className="mt-1 text-[30px] font-bold leading-[1.15] tracking-tight text-neutral-900">{title || "How the trip goes"}</h1>
        <p className="mt-2 text-[13px] text-neutral-500">
          {[trip.postBy && `Last edited by ${trip.postBy}`, trip.postAt && when(trip.postAt), `${minutes} min read`].filter(Boolean).join(" · ")}
        </p>
        <div className="mt-4">
          <PostBody
            blocks={blocks}
            trip={start ? { sched: buildSchedule(acc.days, trip.stays, trip.legs, trip.plans), start, href: `/event/${id}?tab=schedule` } : undefined}
          />
        </div>
        <div className="mt-10 flex items-center justify-between border-t border-neutral-200 pt-4">
          <span className="text-[14px] text-neutral-500">Questions about the plan?</span>
          <Link href={`/chat/${id}`} className="rounded-full border border-neutral-200 px-3.5 py-1.5 text-[14px] font-bold text-neutral-900">
            Open chat
          </Link>
        </div>
      </article>
    </main>
  );
}
