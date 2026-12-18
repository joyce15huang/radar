"use server";

import { revalidatePath } from "next/cache";
import { notify } from "@/lib/push";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActor } from "@/lib/actor";
import { createDirectEvent } from "@/app/poll-actions";
import { isoFromLocal } from "@/lib/localDateTime";
import { addDays, isYmd, tripLabel } from "@/lib/itinerary";
import {
  cleanConfs,
  cleanLegData,
  cleanPlanData,
  cleanPostDoc,
  cleanStayData,
  MAX_TRIP_DAYS,
  placeStay,
  type PostDoc,
  type Stay,
} from "@/lib/trip";
import { loadTrip, syncItinerary, tripAccess } from "@/lib/tripServer";

export interface TripResult {
  ok: boolean;
  error?: string;
  eventId?: string;
  id?: string;
}

const NEEDS_0053 = "Trips need database migration 0053 — run it in Supabase, then try again.";

function safeTz(tz: unknown): string {
  try {
    if (typeof tz === "string" && tz) {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return tz;
    }
  } catch {}
  return "America/Los_Angeles";
}
const dayCount = (start: string, end: string) =>
  Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86_400_000) + 1;
const blankDays = (n: number) => Array.from({ length: n }, () => ({ items: [] }));

/** A new trip: a name and its dates. Everything else gets filled in on its page. */
export async function createTrip(input: { title: string; start: string; end: string; tz: string }): Promise<TripResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const title = String(input.title ?? "").trim().slice(0, 120);
  if (!title) return { ok: false, error: "Give the trip a name." };
  if (!isYmd(input.start) || !isYmd(input.end)) return { ok: false, error: "Pick the dates." };
  const days = dayCount(input.start, input.end);
  if (days < 1) return { ok: false, error: "The trip ends before it starts." };
  if (days > MAX_TRIP_DAYS) return { ok: false, error: `Trips can be up to ${MAX_TRIP_DAYS} days.` };
  const tz = safeTz(input.tz);

  const admin = createAdminClient();
  const probe = await admin.from("events").select("is_trip, trip_post").limit(1);
  if (probe.error) return { ok: false, error: NEEDS_0053 };

  const res = await createDirectEvent({
    title,
    eventTime: tripLabel(input.start, days),
    startsAt: isoFromLocal(input.start, null, tz),
    hasTime: false,
    endsAt: isoFromLocal(input.end, "23:59", tz),
    recipientIds: [],
    allowSolo: true,
  });
  if (!res.ok || !res.eventId) return { ok: false, error: res.error ?? "Couldn't create the trip." };
  const { error } = await admin
    .from("events")
    .update({ is_trip: true, itinerary: blankDays(days), modules: ["expenses"] })
    .eq("id", res.eventId);
  if (error) return { ok: false, error: error.message };
  return { ok: true, eventId: res.eventId };
}

/**
 * Turn an existing plan (a Find a time group chat, usually) into a trip with
 * these dates. Host only. Its people, chat and votes stay; a draft goes on
 * everyone's calendar now.
 */
export async function makeTrip(input: { eventId: string; start: string; end: string; tz: string }): Promise<TripResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  if (!isYmd(input.start) || !isYmd(input.end)) return { ok: false, error: "Pick the dates." };
  const days = dayCount(input.start, input.end);
  if (days < 1) return { ok: false, error: "The trip ends before it starts." };
  if (days > MAX_TRIP_DAYS) return { ok: false, error: `Trips can be up to ${MAX_TRIP_DAYS} days.` };
  const tz = safeTz(input.tz);
  const admin = createAdminClient();
  const { data: ev, error: evErr } = await admin
    .from("events")
    .select("creator_id, title, is_trip, modules")
    .eq("id", input.eventId)
    .maybeSingle();
  if (evErr) return { ok: false, error: /is_trip/.test(evErr.message) ? NEEDS_0053 : evErr.message };
  if (!ev) return { ok: false, error: "That plan is gone." };
  if (ev.creator_id !== actor.actorId) return { ok: false, error: "Only the host can make it a trip." };
  if (ev.is_trip) return { ok: true, eventId: input.eventId };

  const eventTime = tripLabel(input.start, days);
  const startsAt = isoFromLocal(input.start, null, tz);
  const endsAt = isoFromLocal(addDays(input.start, days - 1), "23:59", tz);
  const modules = [...new Set([...(((ev.modules as string[] | null) ?? []) as string[]), "expenses"])];
  const { error } = await admin
    .from("events")
    .update({ is_trip: true, itinerary: blankDays(days), modules, event_time: eventTime, starts_at: startsAt })
    .eq("id", input.eventId);
  if (error) return { ok: false, error: error.message };

  // Every copy gets the dates; a draft (not a plan yet) becomes a real one.
  const { data: cards } = await admin
    .from("cards")
    .select("id, user_id, status, content")
    .eq("event_id", input.eventId)
    .eq("type", "social_invite");
  const guests: string[] = [];
  for (const c of cards ?? []) {
    const content: Record<string, string> = { ...((c.content ?? {}) as Record<string, string>), eventTime, startsAt: startsAt ?? "", endsAt: endsAt ?? "" };
    delete content.draft;
    await admin.from("cards").update({ content }).eq("id", c.id);
    if (c.user_id !== actor.actorId && c.status !== "dismissed") guests.push(c.user_id as string);
  }
  if (guests.length)
    notify(guests, {
      title: `It's a trip: ${(ev.title as string) || "your plan"}`,
      body: `${eventTime} · are you in?`,
      url: `/event/${input.eventId}`,
      tag: `invite-${input.eventId}`,
      answerEventId: input.eventId,
    });
  syncLater(input.eventId, days);
  return done(input.eventId, { eventId: input.eventId });
}

async function gate(eventId: string) {
  const actor = await getActor();
  if (!actor) return { error: "You're not signed in." } as const;
  const admin = createAdminClient();
  const acc = await tripAccess(admin, eventId, actor.actorId);
  if (!acc.ok || !acc.isTrip) return { error: "You're not on this trip." } as const;
  return { admin, acc, actorId: actor.actorId } as const;
}
/** Re-draw the calendar copy after the response is sent: the person doesn't wait for it. */
function syncLater(eventId: string, days: number) {
  after(async () => {
    try {
      await syncItinerary(createAdminClient(), eventId, days);
    } catch {}
  });
}
function done(eventId: string, extra: Partial<TripResult> = {}): TripResult {
  revalidatePath(`/event/${eventId}`);
  revalidatePath("/calendar");
  return { ok: true, ...extra };
}

// ---------- Stays ----------
/** Fill nights [from, from+nights) with a stay (new, or an existing one moved/stretched). */
export async function setStay(input: {
  eventId: string;
  id?: string | null;
  name: string;
  url?: string | null;
  image?: string | null;
  site?: string | null;
  from: number;
  nights: number;
  links?: string[];
  photos?: string[];
  note?: string | null;
}): Promise<TripResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc, actorId } = g;
  const data = cleanStayData(input, acc.days);
  if (!data) return { ok: false, error: "Give the stay a name or a link." };

  const t = await loadTrip(admin, input.eventId, acc.days);
  if (input.id && !t.stays.some((s) => s.id === input.id)) return { ok: false, error: "That stay is gone." };
  const { trimmed, removed } = placeStay(t.stays, input.id ?? "", data.from, data.nights);
  for (const s of trimmed) {
    const { id, by: _by, ...rest } = s;
    void _by;
    await admin.from("trip_items").update({ data: rest }).eq("id", id);
  }
  if (removed.length) await admin.from("trip_items").delete().in("id", removed);

  let id = input.id ?? undefined;
  if (id) {
    await admin.from("trip_items").update({ data }).eq("id", id);
  } else {
    const { data: row, error } = await admin
      .from("trip_items")
      .insert({ event_id: input.eventId, kind: "stay", data, created_by: actorId })
      .select("id")
      .single();
    if (error) return { ok: false, error: error.message };
    id = row.id as string;
  }
  syncLater(input.eventId, acc.days);
  return done(input.eventId, { id });
}

/** Put the stays back exactly as they were (Undo). */
export async function restoreStays(eventId: string, before: Stay[]): Promise<TripResult> {
  const g = await gate(eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc, actorId } = g;
  const now = await loadTrip(admin, eventId, acc.days);
  const keepIds = new Set(before.map((s) => s.id));
  const drop = now.stays.filter((s) => !keepIds.has(s.id)).map((s) => s.id);
  if (drop.length) await admin.from("trip_items").delete().eq("event_id", eventId).in("id", drop);
  for (const s of before.slice(0, 60)) {
    const data = cleanStayData(s, acc.days);
    if (!data || typeof s.id !== "string") continue;
    if (now.stays.some((x) => x.id === s.id)) {
      await admin.from("trip_items").update({ data }).eq("id", s.id).eq("event_id", eventId);
    } else {
      await admin.from("trip_items").insert({ event_id: eventId, kind: "stay", data, created_by: actorId });
    }
  }
  syncLater(eventId, acc.days);
  return done(eventId);
}

export async function removeTripItem(eventId: string, id: string): Promise<TripResult> {
  const g = await gate(eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc, actorId } = g;
  const { data: row } = await admin.from("trip_items").select("created_by, kind").eq("id", id).eq("event_id", eventId).maybeSingle();
  if (!row) return done(eventId);
  // Stays and plans are shared: anyone on the trip can clear them. A ride belongs to whoever added it (or the host).
  if (row.kind === "leg" && row.created_by !== actorId && !acc.isHost)
    return { ok: false, error: "Only whoever added it can remove it." };
  await admin.from("trip_items").delete().eq("id", id).eq("event_id", eventId);
  syncLater(eventId, acc.days);
  return done(eventId);
}

// ---------- Getting around ----------
export async function addLeg(input: {
  eventId: string;
  mode: string;
  title: string;
  from: string;
  to: string;
  day: number;
  time: string | null;
  arrive?: string | null;
  conf?: string | null;
}): Promise<TripResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc, actorId } = g;
  const conf = String(input.conf ?? "").trim().slice(0, 40);
  const data = cleanLegData({ ...input, confs: conf ? { [actorId]: conf } : {} }, acc.days);
  if (!data) return { ok: false, error: "Add a flight number, or where from and to." };
  const { data: row, error } = await admin
    .from("trip_items")
    .insert({ event_id: input.eventId, kind: "leg", data, created_by: actorId })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  await admin.from("trip_riders").insert({ item_id: row.id, user_id: actorId });
  syncLater(input.eventId, acc.days);
  return done(input.eventId, { id: row.id as string });
}

/** +1 (or leave) a ride someone already added. */
export async function toggleRide(eventId: string, legId: string): Promise<TripResult> {
  const g = await gate(eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, actorId } = g;
  const { data: leg } = await admin.from("trip_items").select("id").eq("id", legId).eq("event_id", eventId).eq("kind", "leg").maybeSingle();
  if (!leg) return { ok: false, error: "That ride is gone." };
  const { data: mine } = await admin.from("trip_riders").select("item_id").eq("item_id", legId).eq("user_id", actorId).maybeSingle();
  if (mine) {
    await admin.from("trip_riders").delete().eq("item_id", legId).eq("user_id", actorId);
    await writeConf(admin, legId, actorId, "");
  } else await admin.from("trip_riders").insert({ item_id: legId, user_id: actorId });
  return done(eventId);
}

type AdminClient = ReturnType<typeof createAdminClient>;
async function writeConf(admin: AdminClient, legId: string, who: string, conf: string) {
  const { data: row } = await admin.from("trip_items").select("data").eq("id", legId).maybeSingle();
  if (!row) return;
  const data = { ...((row.data ?? {}) as Record<string, unknown>) };
  const confs = cleanConfs(data.confs);
  if (conf) confs[who] = conf;
  else delete confs[who];
  await admin.from("trip_items").update({ data: { ...data, confs } }).eq("id", legId);
}

/** Your own confirmation number for a ride you're on. Only you see it. */
export async function setRideConf(eventId: string, legId: string, conf: string): Promise<TripResult> {
  const g = await gate(eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, actorId } = g;
  const { data: leg } = await admin.from("trip_items").select("id").eq("id", legId).eq("event_id", eventId).eq("kind", "leg").maybeSingle();
  if (!leg) return { ok: false, error: "That ride is gone." };
  const { data: mine } = await admin.from("trip_riders").select("item_id").eq("item_id", legId).eq("user_id", actorId).maybeSingle();
  if (!mine) return { ok: false, error: "Tap +1 first to join this ride." };
  await writeConf(admin, legId, actorId, String(conf ?? "").trim().slice(0, 40));
  return done(eventId);
}

// ---------- Plans & tours ----------
export async function addPlan(input: {
  eventId: string;
  title: string;
  day: number;
  endDay: number;
  time: string | null;
  pos?: number | null;
  free?: boolean;
  note?: string | null;
  links?: string[];
  photos?: string[];
}): Promise<TripResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc, actorId } = g;
  const data = cleanPlanData(input, acc.days);
  if (!data) return { ok: false, error: "Name the plan and pick a day." };
  const { data: row, error } = await admin
    .from("trip_items")
    .insert({ event_id: input.eventId, kind: "plan", data, created_by: actorId })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  syncLater(input.eventId, acc.days);
  return done(input.eventId, { id: row.id as string });
}

// ---------- The itinerary post ----------
export async function savePost(eventId: string, doc: PostDoc): Promise<TripResult> {
  const g = await gate(eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, actorId } = g;
  const post = cleanPostDoc(doc);
  const { error } = await admin
    .from("events")
    .update({ trip_post: post, trip_post_by: actorId, trip_post_at: new Date().toISOString() })
    .eq("id", eventId);
  if (error) return { ok: false, error: error.message };
  revalidatePath(`/event/${eventId}/itinerary`);
  return done(eventId);
}

// ---------- Dates ----------
/** Host only: new start/end. Stays, rides and plans keep their day numbers. */
export async function setTripDates(input: { eventId: string; start: string; end: string; tz: string }): Promise<TripResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc } = g;
  if (!acc.isHost) return { ok: false, error: "Only the host can change the dates." };
  if (!isYmd(input.start) || !isYmd(input.end)) return { ok: false, error: "Pick the dates." };
  const days = dayCount(input.start, input.end);
  if (days < 1) return { ok: false, error: "The trip ends before it starts." };
  if (days > MAX_TRIP_DAYS) return { ok: false, error: `Trips can be up to ${MAX_TRIP_DAYS} days.` };
  const tz = safeTz(input.tz);
  const eventTime = tripLabel(input.start, days);
  const startsAt = isoFromLocal(input.start, null, tz);
  const endsAt = isoFromLocal(addDays(input.start, days - 1), "23:59", tz);

  // Trim what no longer fits before the itinerary changes length.
  const t = await loadTrip(admin, input.eventId, acc.days);
  for (const s of t.stays) {
    const nights = Math.min(s.nights, days - 1 - s.from);
    if (nights < 1) await admin.from("trip_items").delete().eq("id", s.id);
    else if (nights !== s.nights) {
      const { id, by: _b, ...rest } = s;
      void _b;
      await admin.from("trip_items").update({ data: { ...rest, nights } }).eq("id", id);
    }
  }
  const gone = [...t.legs.filter((l) => l.day >= days), ...t.plans.filter((p) => p.day >= days)].map((x) => x.id);
  if (gone.length) await admin.from("trip_items").delete().in("id", gone);
  for (const p of t.plans.filter((p) => p.day < days && p.endDay >= days)) {
    const { id, by: _b, ...rest } = p;
    void _b;
    await admin.from("trip_items").update({ data: { ...rest, endDay: days - 1 } }).eq("id", id);
  }

  await admin
    .from("events")
    .update({ event_time: eventTime, starts_at: startsAt, itinerary: blankDays(days) })
    .eq("id", input.eventId);
  const { data: cards } = await admin.from("cards").select("id, content").eq("event_id", input.eventId).eq("type", "social_invite");
  for (const c of cards ?? []) {
    const content = { ...((c.content ?? {}) as Record<string, string>), eventTime, startsAt: startsAt ?? "", endsAt: endsAt ?? "" };
    await admin.from("cards").update({ content }).eq("id", c.id);
  }
  syncLater(input.eventId, days);
  return done(input.eventId);
}

// ---------- Editing ----------
/** Change a ride. Whoever added it (or the host) can; everyone's confirmation numbers are kept. */
export async function updateLeg(input: {
  eventId: string;
  id: string;
  mode: string;
  title: string;
  from: string;
  to: string;
  day: number;
  time: string | null;
  arrive?: string | null;
}): Promise<TripResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc, actorId } = g;
  const { data: row } = await admin
    .from("trip_items")
    .select("created_by, data")
    .eq("id", input.id)
    .eq("event_id", input.eventId)
    .eq("kind", "leg")
    .maybeSingle();
  if (!row) return { ok: false, error: "That ride is gone." };
  if (row.created_by !== actorId && !acc.isHost) return { ok: false, error: "Only whoever added it can change it." };
  const confs = cleanConfs(((row.data ?? {}) as Record<string, unknown>).confs);
  const data = cleanLegData({ ...input, confs }, acc.days);
  if (!data) return { ok: false, error: "Add a flight number, or where from and to." };
  const { error } = await admin.from("trip_items").update({ data }).eq("id", input.id);
  if (error) return { ok: false, error: error.message };
  syncLater(input.eventId, acc.days);
  return done(input.eventId);
}

/** Change a plan or tour (anyone on the trip): title, days, time, notes, links, screenshots. */
export async function updatePlan(input: {
  eventId: string;
  id: string;
  title: string;
  day: number;
  endDay: number;
  time: string | null;
  pos?: number | null;
  free?: boolean;
  note?: string | null;
  links?: string[];
  photos?: string[];
}): Promise<TripResult> {
  const g = await gate(input.eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc } = g;
  const data = cleanPlanData(input, acc.days);
  if (!data) return { ok: false, error: "Name the plan and pick a day." };
  const { data: rows, error } = await admin
    .from("trip_items")
    .update({ data })
    .eq("id", input.id)
    .eq("event_id", input.eventId)
    .eq("kind", "plan")
    .select("id");
  if (error) return { ok: false, error: error.message };
  if (!rows?.length) return { ok: false, error: "That plan is gone." };
  syncLater(input.eventId, acc.days);
  return done(input.eventId);
}

/** After a drag on the schedule (or a time cleared): the item's new time and hidden position. */
export async function movePlan(eventId: string, move: { id: string; time: string | null; pos: number | null }): Promise<TripResult> {
  const g = await gate(eventId);
  if ("error" in g) return { ok: false, error: g.error };
  const { admin, acc } = g;
  const { data: r } = await admin.from("trip_items").select("id, data").eq("id", move.id).eq("event_id", eventId).eq("kind", "plan").maybeSingle();
  if (!r) return { ok: false, error: "That's gone." };
  const data = cleanPlanData({ ...((r.data ?? {}) as Record<string, unknown>), time: move.time, pos: move.pos }, acc.days);
  if (data) await admin.from("trip_items").update({ data }).eq("id", r.id);
  syncLater(eventId, acc.days);
  return done(eventId);
}
