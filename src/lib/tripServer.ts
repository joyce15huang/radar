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
  // Both lookups at once: one round trip instead of two.
  const [{ data: ev, error }, { data: card }] = await Promise.all([
    admin.from("events").select("creator_id, is_trip, itinerary").eq("id", eventId).maybeSingle(),
    admin
      .from("cards")
      .select("id")
      .eq("event_id", eventId)
      .eq("user_id", actorId)
      .eq("type", "social_invite")
      .neq("status", "dismissed")
      .limit(1)
      .maybeSingle(),
  ]);
  if (error || !ev) return no;
  const days = cleanItinerary(ev.itinerary).length;
  const base = { isTrip: !!ev.is_trip, days, creatorId: ev.creator_id as string };
  if (ev.creator_id === actorId) return { ...base, ok: true, isHost: true };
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
type Prof = { username: string | null; display_name: string | null } | null;
const nameOf = (p: Prof) => (p?.display_name as string) || (p?.username ? `@${p.username}` : "") || "Someone";

/** `me`: the viewer, so each ride carries only their own confirmation number. One round trip. */
export async function loadTrip(admin: Admin, eventId: string, days: number, me?: string): Promise<TripData> {
  // Riders and names come embedded, so this is two parallel queries instead of four in a row.
  const [itemsRes, evRes] = await Promise.all([
    admin
      .from("trip_items")
      .select("id, kind, data, created_by, created_at, trip_riders(user_id, created_at, profiles(username, display_name))")
      .eq("event_id", eventId)
      .order("created_at"),
    admin.from("events").select("trip_post, trip_post_by, trip_post_at, author:profiles!trip_post_by(username, display_name)").eq("id", eventId).maybeSingle(),
  ]);
  type Row = {
    id: string;
    kind: string;
    data: unknown;
    created_by: string;
    trip_riders?: { user_id: string; created_at: string; profiles: Prof }[];
  };
  let rows = (itemsRes.data ?? []) as unknown as Row[];
  if (itemsRes.error) {
    // Fallback without embedding (e.g. relations not visible to the API yet).
    const { data } = await admin.from("trip_items").select("id, kind, data, created_by, created_at").eq("event_id", eventId).order("created_at");
    rows = (data ?? []) as Row[];
    const ids = rows.filter((r) => r.kind === "leg").map((r) => r.id);
    if (ids.length) {
      const { data: rs } = await admin.from("trip_riders").select("item_id, user_id, created_at").in("item_id", ids).order("created_at");
      const names = await namesFor(admin, ((rs ?? []) as { user_id: string }[]).map((r) => r.user_id));
      for (const r of rows)
        r.trip_riders = ((rs ?? []) as { item_id: string; user_id: string; created_at: string }[])
          .filter((x) => x.item_id === r.id)
          .map((x) => ({ user_id: x.user_id, created_at: x.created_at, profiles: { username: null, display_name: names.get(x.user_id) ?? null } }));
    }
  }
  let ev = evRes.data as { trip_post: unknown; trip_post_by: string | null; trip_post_at: string | null; author?: Prof } | null;
  if (evRes.error) {
    const { data } = await admin.from("events").select("trip_post, trip_post_by, trip_post_at").eq("id", eventId).maybeSingle();
    ev = data as typeof ev;
    if (ev?.trip_post_by) ev.author = { username: null, display_name: (await namesFor(admin, [ev.trip_post_by])).get(ev.trip_post_by) ?? null };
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
        const riders: Person[] = (r.trip_riders ?? [])
          .slice()
          .sort((a, b) => a.created_at.localeCompare(b.created_at))
          .map((x) => ({ id: x.user_id, name: nameOf(x.profiles) }));
        legs.push({ id: r.id, by: r.created_by, riders, myConf: (me && confs[me]) || null, ...rest });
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
    postBy: ev?.trip_post_by ? nameOf(ev.author ?? null) : null,
    postAt: ev?.trip_post_at ?? null,
  };
}

/** Keep events.itinerary (what the calendar draws) in step with the pieces. */
export async function syncItinerary(admin: Admin, eventId: string, days: number) {
  const t = await loadTrip(admin, eventId, days);
  const itin = toItinDays(buildSchedule(days, t.stays, t.legs, t.plans));
  await admin.from("events").update({ itinerary: itin }).eq("id", eventId);
}
