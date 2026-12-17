import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import { loadTrip, tripAccess } from "@/lib/tripServer";
import { buildSchedule } from "@/lib/trip";
import { serverTimeZone } from "@/lib/tz";
import { dayInTz } from "@/lib/calendarSort";
import { PostEditor } from "@/components/trip/PostEditor";

/** Anyone on the trip can write and edit the itinerary post. */
export default async function EditTripItineraryPage({ params }: { params: Promise<{ id: string }> }) {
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
  return (
    <PostEditor
      eventId={id}
      tripTitle={(ev?.title as string | undefined) ?? "Trip"}
      initial={trip.post}
      strip={start ? { sched: buildSchedule(acc.days, trip.stays, trip.legs, trip.plans), start, href: `/event/${id}?tab=schedule` } : undefined}
    />
  );
}
