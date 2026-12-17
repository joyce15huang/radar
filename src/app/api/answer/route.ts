// Answering an invite from its notification (the I'm in / Maybe buttons on the
// push). The service worker posts here with the person's own session cookie.
import { NextResponse } from "next/server";
import { getActor } from "@/lib/actor";
import { createAdminClient } from "@/lib/supabase/admin";
import { setMaybe, updateCardStatus } from "@/app/feed-actions";

export async function POST(req: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ ok: false, error: "signed out" }, { status: 401 });
  let body: { eventId?: unknown; answer?: unknown } = {};
  try {
    body = await req.json();
  } catch {}
  const eventId = typeof body.eventId === "string" ? body.eventId : "";
  const answer = body.answer === "in" || body.answer === "maybe" ? body.answer : null;
  if (!/^[0-9a-f-]{36}$/i.test(eventId) || !answer) return NextResponse.json({ ok: false }, { status: 400 });

  const { data: card } = await createAdminClient()
    .from("cards")
    .select("id")
    .eq("event_id", eventId)
    .eq("user_id", actor.actorId)
    .eq("type", "social_invite")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!card) return NextResponse.json({ ok: false }, { status: 404 });

  if (answer === "in") {
    const res = await updateCardStatus(card.id as string, "accepted");
    return NextResponse.json({ ok: res?.state !== "full", state: res?.state ?? "going" });
  }
  const res = await setMaybe(card.id as string);
  return NextResponse.json({ ok: res.ok, state: "maybe" });
}
