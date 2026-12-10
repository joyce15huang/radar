import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import { loadTrip, tripAccess } from "@/lib/tripServer";
import { PostEditor } from "@/components/trip/PostEditor";

/** Anyone on the trip can write and edit the itinerary post. */
export default async function EditTripItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await getActor();
  if (!actor) redirect("/login");
  const admin = createAdminClient();
  const acc = await tripAccess(admin, id, actor.actorId);
  if (!acc.ok || !acc.isTrip) notFound();
  const [{ data: ev }, trip] = await Promise.all([
    admin.from("events").select("title").eq("id", id).maybeSingle(),
    loadTrip(admin, id, acc.days),
  ]);
  return <PostEditor eventId={id} tripTitle={(ev?.title as string | undefined) ?? "Trip"} initial={trip.post} />;
}
