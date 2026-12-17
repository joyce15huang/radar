import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Pencil } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import { EventActions } from "@/components/EventActions";
import { EventHeader } from "@/components/EventHeader";
import { PeopleSection } from "@/components/PeopleSection";
import { CarpoolSection } from "@/components/CarpoolSection";
import { LedgerSection } from "@/components/LedgerSection";
import { TaskSection } from "@/components/TaskSection";
import { MessageCircle, ChevronRight as OpenArrow } from "lucide-react";
import { EventFeePanel } from "@/components/EventFeePanel";
import { PostComposer } from "@/components/PostComposer";
import { AddSectionBar } from "@/components/SectionControls";
import { EventPhotos } from "@/components/EventPhotos";
import { PlanMenu } from "@/components/PlanMenu";
import { VoteSection } from "@/components/VoteSection";
import { loadVotes } from "@/lib/voteServer";
import { AskStatus, ItsOn } from "@/components/AskStatus";
import { checkTipping } from "@/lib/tipping";
import { getEventRoster } from "@/app/roster-actions";
import { capInfo } from "@/lib/capacity";
import { getGameHeadcount } from "@/app/team-actions";
import { TeamGamePanel } from "@/components/team/TeamGamePanel";
import type { ViewerPhoto } from "@/components/PhotoViewer";
import { serverTimeZone } from "@/lib/tz";
import { dayInTz } from "@/lib/calendarSort";
import { publicImageUrl } from "@/lib/storage";
import { cleanItinerary, addDays } from "@/lib/itinerary";
import { ItinerarySection } from "@/components/itinerary/ItinerarySection";
import { loadTrip } from "@/lib/tripServer";
import { buildSchedule, postCover, postIntro, postStats } from "@/lib/trip";
import { TripView } from "@/components/trip/TripView";
import { PostBody } from "@/components/trip/PostBody";

interface EventRow {
  id: string;
  creator_id: string;
  title: string | null;
  event_time: string | null;
  location: string | null;
  note: string | null;
  summary: string | null;
  source_url: string | null;
  starts_at: string | null;
  fee_cents: number | null;
  payment_link: string | null;
  venmo_id: string | null;
  zelle_id: string | null;
  allow_reinvite: boolean | null;
  modules: string[] | null;
}

/**
 * The canonical detail page for one shared event — the single home for
 * everything about it. Today it carries Overview + Cost + People; the ledger,
 * carpool, tasks, and comments modules will each land as another section here.
 * Authorized: only the host or someone on the guest list may view it.
 */
export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; when?: string; on?: string }>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const actor = await getActor();
  if (!actor) redirect("/login");
  const { actorId } = actor;

  const admin = createAdminClient();
  // Everything that only needs the event id starts at once (one round trip, not six).
  const [{ data: evData }, { data: myCard }, cap, team, tz, { data: itinRow }, { data: tripRow }] = await Promise.all([
    admin
      .from("events")
      .select(
        "id, creator_id, title, event_time, location, note, summary, source_url, starts_at, fee_cents, payment_link, venmo_id, zelle_id, allow_reinvite, modules",
      )
      .eq("id", id)
      .maybeSingle(),
    admin
      .from("cards")
      .select("id, status, content")
      .eq("event_id", id)
      .eq("user_id", actorId)
      .eq("type", "social_invite")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
    capInfo(admin, id),
    getGameHeadcount(id),
    serverTimeZone(),
    // Itinerary (before migration 0047 the column doesn't exist: no itinerary).
    admin.from("events").select("itinerary").eq("id", id).maybeSingle(),
    // Trips (before migration 0053 the column doesn't exist: not a trip).
    admin.from("events").select("is_trip").eq("id", id).maybeSingle(),
  ]);
  const ev = (evData as EventRow) ?? null;
  if (!ev) notFound();

  const isHost = ev.creator_id === actorId;
  // Everyone sees the same plan; only the host gets an Edit button, and edits happen in Edit mode.
  const editing = isHost && sp.edit === "1";

  // Authorize: host, or someone who holds an invite card for this event.
  // (Only the invite card — "details updated" / nudge notes share the event_id.)
  if (!isHost && !myCard) notFound();

  // Everything else that needs only the event row starts now, together (one wait, not one per query).
  const hostP = isHost
    ? Promise.resolve(null)
    : Promise.resolve(admin.from("profiles").select("username, email").eq("id", ev.creator_id).maybeSingle()).then((r) => r.data);
  // Anyone besides the host on the plan yet? (Cancel plan vs Remove from calendar.)
  const hasGuestsP = isHost
    ? Promise.resolve(
        admin
          .from("cards")
          .select("id", { count: "exact", head: true })
          .eq("event_id", id)
          .neq("user_id", ev.creator_id)
          .neq("type", "event_update")
          .neq("status", "dismissed"),
      ).then((r) => (r.count ?? 0) > 0)
    : Promise.resolve(false);
  // The guest list arrives with the page (no second loading state for Guests).
  const rosterP = getEventRoster(id).catch(() => null);

  // A trip's pieces start loading now, alongside the rest of the page.
  const isTripEvent = !!(tripRow as { is_trip?: boolean } | null)?.is_trip;
  const tripP = isTripEvent
    ? loadTrip(admin, id, cleanItinerary((itinRow as { itinerary?: unknown } | null)?.itinerary).length, actorId)
    : null;
  // Tasks not done yet (none assigned, or someone on it hasn't checked it off): the Tasks tab's number.
  const openTasksP = isTripEvent
    ? Promise.resolve(admin.from("event_tasks").select("id, event_task_assignees(done)").eq("event_id", id)).then(({ data, error }) =>
        error
          ? 0
          : ((data ?? []) as { event_task_assignees: { done: boolean }[] | null }[]).filter(
              (t) => !(t.event_task_assignees?.length && t.event_task_assignees.every((a) => a.done)),
            ).length,
      )
    : Promise.resolve(0);

  // Votes ("Where are we staying?"), loading alongside the rest. [] before migration 0055.
  const votesP = isTripEvent ? Promise.resolve([]) : loadVotes(admin, id);
  // The goal ("on at 4 by Fri"): locks or lapses here if it's due. null before 0056.
  const tippingP = isTripEvent ? Promise.resolve(null) : checkTipping(admin, id);

  const myContent = (myCard?.content ?? {}) as Record<string, string | null>;
  const feePaid = myContent.feePaid === "true";
  const feeCents = ev.fee_cents ?? 0;
  const modules = (ev.modules ?? []) as string[];
  const hasMod = (m: string) => modules.includes(m);

  const isGuest = !isHost && !!myCard;
  const allowReinvite = ev.allow_reinvite ?? false;
  // Guest limit + waitlist (no limit until migration 0041 runs).
  // Team game/practice: In/Maybe/Out + headcount replace the RSVP and guest list.
  const myWaitIdx = myCard ? cap.waitlisted.findIndex((w) => w.cardId === myCard.id) : -1;
  const rsvpStatus: "accepted" | "maybe" | "pending" | "waitlisted" | "none" =
    myCard?.status === "accepted"
      ? "accepted"
      : myWaitIdx >= 0
        ? "waitlisted"
        : myCard?.status === "pending"
          ? (myCard.content as Record<string, unknown> | null)?.maybe === "true"
            ? "maybe"
            : "pending"
          : "none";
  const hasTime = ev.starts_at ? /T\d\d:\d\d/.test(ev.starts_at) : false;

  const [hp, hasGuests, roster] = await Promise.all([hostP, hasGuestsP, rosterP]);
  let hostName = isHost ? "you" : "the host";
  if (!isHost) {
    hostName = hp?.username
      ? `@${hp.username}`
      : ((hp?.email as string | null)?.split("@")[0] ?? "the host");
  }

  const title = ev.title ?? "Event";
  const when = ev.event_time ?? "";
  const sourceUrl = ev.source_url ?? null;

  // Before the event the page is for planning; once its day has passed it
  // leads with photos and settling up, and tucks the plan away.
  const eventDay = ev.starts_at ? dayInTz(ev.starts_at, tz) : null;
  const today = dayInTz(Date.now(), tz);
  // Itinerary (before migration 0047 the column doesn't exist: no itinerary).
  const itinerary = cleanItinerary((itinRow as { itinerary?: unknown } | null)?.itinerary);
  // A trip stays "upcoming" until its last day has passed.
  const lastDay = eventDay && itinerary.length > 1 ? addDays(eventDay, itinerary.length - 1) : eventDay;
  const isPast = !!lastDay && !!today && lastDay < today;
  const itinerarySection =
    itinerary.length > 0 && eventDay ? (
      <ItinerarySection eventId={id} start={eventDay} days={itinerary} isHost={isHost} />
    ) : null;

  // Photos = posts linked to this event, from anyone on it.
  let photos: ViewerPhoto[] = [];
  let photoPeople = 0;
  if (isPast && !isTripEvent) {
    const { data: postRows } = await admin
      .from("posts")
      .select("id, author_id, image_path, image_paths, created_at")
      .eq("event_id", id)
      .order("created_at", { ascending: false });
    const rows = (postRows ?? []) as {
      id: string;
      author_id: string;
      image_path: string | null;
      image_paths: string[] | null;
      created_at: string;
    }[];
    photoPeople = new Set(rows.map((r) => r.author_id)).size;
    const authorIds = [...new Set(rows.map((r) => r.author_id))];
    const { data: authors } = authorIds.length
      ? await admin.from("profiles").select("id, username, display_name").in("id", authorIds)
      : { data: [] as { id: string; username: string | null; display_name: string | null }[] };
    const nameOf = new Map(
      (authors ?? []).map((a) => [a.id as string, (a.display_name as string) || (a.username as string) || "someone"]),
    );
    photos = rows
      .flatMap((r) => {
        const paths = r.image_paths?.length ? r.image_paths : r.image_path ? [r.image_path] : [];
        const date = new Date(r.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz });
        return paths.map((path, index) => ({
          postId: r.id,
          index,
          url: publicImageUrl(path) ?? "",
          author: r.author_id === actorId ? "You" : nameOf.get(r.author_id) ?? "someone",
          date,
        }));
      })
      .filter((p) => p.url)
      .slice(0, 60);
  }

  const headerData = {
    eventId: id,
    isHost,
    title,
    when,
    location: ev.location ?? "",
    hostName,
    displayNote: ev.note || ev.summary || "",
    sourceUrl,
    startsAt: ev.starts_at ?? null,
    endsAt: myContent.endsAt ?? null,
    hasTime,
    note: ev.note ?? "",
    feeCents,
    paymentLink: ev.payment_link ?? "",
    venmoId: ev.venmo_id ?? "",
    zelleId: ev.zelle_id ?? "",
    cardId: myCard?.id as string | undefined,
    feePaid,
    capacity: cap.capacity,
    waitlistOn: cap.waitlist,
    goingCount: cap.going,
    waitlistCount: cap.waitlisted.length,
  };

  const people = (
    <PeopleSection
      eventId={id}
      eventTitle={title}
      canInvite={isHost || (isGuest && allowReinvite)}
      isHost={isHost}
      allowReinvite={allowReinvite}
      editing={editing}
      initialRoster={roster}
    />
  );
  // The chat opens full screen, like any messaging app.
  const chat = (
    <Link
      href={`/chat/${id}`}
      className="flex items-center gap-3 rounded-[18px] bg-white px-4 py-3.5 shadow-[0_8px_24px_rgba(80,50,35,0.07)]"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-fuchsia-100 text-fuchsia-800">
        <MessageCircle className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-bold text-neutral-900">Chat</span>
        <span className="block truncate text-[13px] text-neutral-500">Rides, gear, who&rsquo;s bringing what</span>
      </span>
      <OpenArrow className="h-5 w-5 shrink-0 text-neutral-400" />
    </Link>
  );

  // Trips (migration 0053) get their own page: cover, write-up, Schedule · Bookings · Costs.
  if (tripP && eventDay && itinerary.length > 0) {
    const [trip, openTasks] = await Promise.all([tripP, openTasksP]);
    const cover = postCover(trip.post.blocks);
    return (
      <main className="min-h-dvh bg-linen">
        <div className="mx-auto min-h-dvh max-w-xl px-4 pb-16 pt-3 sm:px-6 sm:pt-6">
          {/* The back arrow lives in TripView: in Edit it returns to the trip, not the calendar. */}
          <TripView
            eventId={id}
            title={title}
            start={eventDay}
            days={itinerary.length}
            stays={trip.stays}
            legs={trip.legs}
            plans={trip.plans}
            post={{
              has: trip.post.blocks.length > 0 || !!trip.post.title,
              title: trip.post.title,
              by: trip.postBy,
              minutes: postStats(trip.post.blocks).minutes,
              cover: cover ? publicImageUrl(cover) : null,
              intro: postIntro(trip.post.blocks),
            }}
            postBody={
              trip.post.blocks.length ? (
                <PostBody
                  blocks={trip.post.blocks}
                  trip={{
                    sched: buildSchedule(itinerary.length, trip.stays, trip.legs, trip.plans),
                    start: eventDay,
                    href: `/event/${id}?tab=schedule`,
                  }}
                />
              ) : null
            }
            me={actorId}
            isHost={isHost}
            chat={chat}
            rsvp={
              isGuest ? (
                <EventActions
                  data={{
                    cardId: myCard?.id as string | undefined,
                    isHost,
                    status: rsvpStatus,
                    capacity: cap.capacity,
                    going: cap.going,
                    waitlistOn: cap.waitlist,
                    waitlistCount: cap.waitlisted.length,
                    myPosition: myWaitIdx >= 0 ? myWaitIdx + 1 : null,
                  }}
                />
              ) : null
            }
            people={people}
            tasks={<TaskSection eventId={id} canRemove={isHost} />}
            openTasks={openTasks}
            costs={<LedgerSection eventId={id} canRemove={isHost} />}
            menu={isHost && myCard?.id ? <PlanMenu cardId={myCard.id as string} eventId={id} hasGuests={hasGuests} /> : null}
          />
        </div>
      </main>
    );
  }

  // Awaited only here, so the votes load alongside everything above.
  const allVotes = await votesP;
  const whenVotes = allVotes.filter((v) => v.kind === "when");
  const otherVotes = allVotes.filter((v) => v.kind !== "when");
  const tipping = await tippingP;
  const amIn = isHost || myCard?.status === "accepted";

  return (
    <main className="min-h-dvh bg-linen">
      <div className="mx-auto min-h-dvh max-w-xl px-4 pb-16 pt-3 sm:px-6 sm:pt-6">
        <div className="mb-2 flex h-12 items-center justify-between">
          <Link
            href={editing ? `/event/${id}` : "/calendar"}
            replace={editing}
            scroll={!editing}
            aria-label={editing ? "Back to the plan" : "Back to Calendar"}
            className="-ml-2 flex h-11 w-11 items-center justify-center rounded-full text-neutral-900 transition hover:bg-neutral-200/60"
          >
            <ChevronLeft className="h-6 w-6" strokeWidth={2.2} />
          </Link>
          <div className="flex items-center gap-2">
          {/* Chat: a small icon up top, same as on a trip (not in Edit). */}
          {!editing && (
            <Link
              href={`/chat/${id}`}
              aria-label="Chat"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-neutral-200 bg-white text-neutral-900 transition hover:bg-neutral-100"
            >
              <MessageCircle className="h-[18px] w-[18px]" />
            </Link>
          )}
          {isHost && (
            <>
            {editing ? (
              <Link
                href={`/event/${id}`}
                replace
                scroll={false}
                className="inline-flex h-10 items-center rounded-full bg-neutral-900 px-5 text-[14px] font-semibold text-white transition hover:bg-neutral-700"
              >
                Done
              </Link>
            ) : (
              <Link
                href={`/event/${id}?edit=1`}
                replace
                scroll={false}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-[14px] font-semibold text-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition hover:bg-neutral-50"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Link>
            )}
            {myCard?.id && <PlanMenu cardId={myCard.id as string} eventId={id} hasGuests={hasGuests} />}
            </>
          )}
          </div>
        </div>

        {tipping?.lockedAt && amIn && !isPast && (
          <ItsOn eventId={id} title={title} when={when} inCount={tipping.inCount} lockedAt={tipping.lockedAt} force={sp.on === "1"} />
        )}

        {isPast ? (
          <>
            <header className="mb-6 space-y-1.5">
              <h1 className="text-[30px] font-bold leading-tight tracking-tight text-neutral-900">{title}</h1>
              <p className="text-sm text-neutral-600">
                {[when, ev.location].filter(Boolean).join(" · ")}
              </p>
            </header>

            <div className="space-y-8">
              <EventPhotos
                photos={photos}
                people={photoPeople}
                title={title}
                addButton={<PostComposer eventId={id} eventDate={eventDay} variant="button" />}
              />

              {feeCents > 0 && (
                <EventFeePanel
                  cardId={myCard?.id as string | undefined}
                  feeCents={feeCents}
                  venmoId={ev.venmo_id || null}
                  zelleId={ev.zelle_id || null}
                  paymentLink={ev.payment_link || null}
                  feePaid={feePaid}
                  isHost={isHost}
                  note={title}
                />
              )}
              {hasMod("expenses") && <LedgerSection eventId={id} canRemove={editing} />}

              <details className="group rounded-2xl bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05)]">
                <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between px-4 text-[15px] font-medium text-neutral-900 [&::-webkit-details-marker]:hidden">
                  Event details
                  <ChevronRight className="h-4 w-4 text-neutral-500 transition group-open:rotate-90" />
                </summary>
                <div className="space-y-8 border-t border-neutral-100 p-4">
                  <EventHeader data={headerData} editing={editing} />
                  {itinerarySection}
                  {people}
                  {hasMod("carpool") && <CarpoolSection eventId={id} canRemove={editing} />}
                  {hasMod("tasks") && <TaskSection eventId={id} canRemove={editing} />}
                </div>
              </details>
            </div>
          </>
        ) : (
          <>
            <EventHeader data={headerData} editing={editing} openWhen={sp.when === "1"} />
            <div className="space-y-8">
              {(myCard?.content as Record<string, unknown> | null)?.draft === "true" && (
                <Link
                  href={`/chat/${id}`}
                  className="flex items-center gap-3 rounded-[18px] bg-fuchsia-50 px-4 py-3.5 text-neutral-900"
                >
                  <MessageCircle className="h-5 w-5 shrink-0 text-fuchsia-800" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold">Not a plan yet</span>
                    <span className="block text-[13px] text-neutral-600">Deciding in the group chat · off calendars until it has a date</span>
                  </span>
                  <OpenArrow className="h-5 w-5 shrink-0 text-neutral-400" />
                </Link>
              )}
              {/* Finding a time: the vote leads the page until it's decided. */}
              {!team && <VoteSection eventId={id} votes={whenVotes} me={actorId} isHost={isHost} whenOnly />}
              {!team && tipping && <AskStatus eventId={id} t={tipping} isHost={isHost} editing={editing} />}
              {itinerarySection}
              {team && <TeamGamePanel eventId={id} data={team} />}
              {isGuest && !team && (
                <EventActions
                  data={{
                    cardId: myCard?.id as string | undefined,
                    isHost,
                    status: rsvpStatus,
                    capacity: cap.capacity,
                    going: cap.going,
                    waitlistOn: cap.waitlist,
                    waitlistCount: cap.waitlisted.length,
                    myPosition: myWaitIdx >= 0 ? myWaitIdx + 1 : null,
                  }}
                />
              )}
              {/* Votes are started from chat now; any already on the plan still show here. */}
              {!team && otherVotes.length > 0 && <VoteSection eventId={id} votes={otherVotes} me={actorId} isHost={isHost} canStart={false} />}
              {!team && people}
              {editing && <AddSectionBar eventId={id} modules={modules} hasGuests={hasGuests} />}
              {hasMod("carpool") && <CarpoolSection eventId={id} canRemove={editing} />}
              {hasMod("tasks") && <TaskSection eventId={id} canRemove={editing} />}
              {hasMod("expenses") && <LedgerSection eventId={id} canRemove={editing} />}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
