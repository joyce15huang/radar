// Server-side reads for trips (service-role client; callers authorize first).
import type { createAdminClient } from "@/lib/supabase/admin";
import { cleanItinerary } from "@/lib/itinerary";
import {
  buildSchedule,
  cleanLegData,
  cleanPlanData,
  cleanPostDoc,
  cleanStayData,
  toItinDays,
  type PostDoc,
  type Leg,
  type Person,
  type PlanItem,
  type Stay,
} from "@/lib/trip";

type Admin = ReturnType<typeof createAdminClient>;

export interface TripAccess {
  ok: boolean;
  isHost: boolean;
  isTrip: boolean;
  days: number;
  creatorId: string | null;
}

/** Host, or anyone holding an invite card for the event. */
export async function tripAccess(admin: Admin, eventId: string, actorId: string): Promise<TripAccess> {
  const no: TripAccess = { ok: false, isHost: false, isTrip: false, days: 0, creatorId: null };
  const { data: ev, error } = await admin
    .from("events")
    .select("creator_id, is_trip, itinerary")
    .eq("id", eventId)
    .maybeSingle();
  if (error || !ev) return no;
  const days = cleanItinerary(ev.itinerary).length;
  const base = { isTrip: !!ev.is_trip, days, creatorId: ev.creator_id as string };
  if (ev.creator_id === actorId) return { ...base, ok: true, isHost: true };
  const { data: card } = await admin
    .from("cards")
    .select("id")
    .eq("event_id", eventId)
    .eq("user_id", actorId)
    .eq("type", "social_invite")
    .neq("status", "dismissed")
    .limit(1)
    .maybeSingle();
  return card ? { ...base, ok: true, isHost: false } : no;
}

export async function namesFor(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const uniq = [...new Set(ids)].filter(Boolean);
  if (!uniq.length) return out;
  const { data } = await admin.from("profiles").select("id, username, display_name").in("id", uniq);
  for (const p of data ?? []) {
    const name = (p.display_name as string) || (p.username ? `@${p.username}` : "") || "Someone";
    out.set(p.id as string, name);
  }
  return out;
}

export interface TripData {
  days: number;
  stays: Stay[];
  legs: Leg[];
  plans: PlanItem[];
  post: PostDoc;
  postBy: string | null;
  postAt: string | null;
}

/** `me`: the viewer, so each ride carries only their own confirmation number. */
export async function loadTrip(admin: Admin, eventId: string, days: number, me?: string): Promise<TripData> {
  const [{ data: items }, { data: ev }] = await Promise.all([
    admin.from("trip_items").select("id, kind, data, created_by, created_at").eq("event_id", eventId).order("created_at"),
    admin.from("events").select("trip_post, trip_post_by, trip_post_at").eq("id", eventId).maybeSingle(),
  ]);
  const rows = (items ?? []) as { id: string; kind: string; data: unknown; created_by: string }[];
  const legIds = rows.filter((r) => r.kind === "leg").map((r) => r.id);
  const { data: riders } = legIds.length
    ? await admin.from("trip_riders").select("item_id, user_id, created_at").in("item_id", legIds).order("created_at")
    : { data: [] };
  const names = await namesFor(admin, [
    ...((riders ?? []) as { user_id: string }[]).map((r) => r.user_id),
    ...(ev?.trip_post_by ? [ev.trip_post_by as string] : []),
  ]);
  const ridersOf = new Map<string, Person[]>();
  for (const r of (riders ?? []) as { item_id: string; user_id: string }[]) {
    const list = ridersOf.get(r.item_id) ?? [];
    list.push({ id: r.user_id, name: names.get(r.user_id) ?? "Someone" });
    ridersOf.set(r.item_id, list);
  }

  const stays: Stay[] = [];
  const legs: Leg[] = [];
  const plans: PlanItem[] = [];
  for (const r of rows) {
    if (r.kind === "stay") {
      const d = cleanStayData(r.data, days);
      if (d) stays.push({ id: r.id, by: r.created_by, ...d });
    } else if (r.kind === "leg") {
      const d = cleanLegData(r.data, days);
      if (d) {
        const { confs, ...rest } = d;
        legs.push({ id: r.id, by: r.created_by, riders: ridersOf.get(r.id) ?? [], myConf: (me && confs[me]) || null, ...rest });
      }
    } else if (r.kind === "plan") {
      const d = cleanPlanData(r.data, days);
      if (d) plans.push({ id: r.id, by: r.created_by, ...d });
    }
  }
  stays.sort((a, b) => a.from - b.from);
  legs.sort((a, b) => a.day - b.day || (a.time ?? "99").localeCompare(b.time ?? "99"));
  plans.sort((a, b) => a.day - b.day);
  return {
    days,
    stays,
    legs,
    plans,
    post: cleanPostDoc(ev?.trip_post),
    postBy: ev?.trip_post_by ? (names.get(ev.trip_post_by as string) ?? null) : null,
    postAt: (ev?.trip_post_at as string | null) ?? null,
  };
}

/** Keep events.itinerary (what the calendar draws) in step with the pieces. */
export async function syncItinerary(admin: Admin, eventId: string, days: number) {
  const t = await loadTrip(admin, eventId, days);
  const itin = toItinDays(buildSchedule(days, t.stays, t.legs, t.plans));
  await admin.from("events").update({ itinerary: itin }).eq("id", eventId);
}
