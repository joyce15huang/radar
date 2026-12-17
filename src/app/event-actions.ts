"use server";

import { notify } from "@/lib/push";
import { capInfo, promoteFromWaitlist, NEEDS_0041 } from "@/lib/capacity";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverTimeZone } from "@/lib/tz";
import { guardedParse } from "@/lib/parse/guarded";
import { normalizeUsername } from "@/lib/username";
import { formatWhen } from "@/lib/localDateTime";
import { getActor } from "@/lib/actor";

const EVENT_COLS =
  "id, creator_id, title, event_time, location, note, source_url, summary, category, starts_at, expires_at, opens_at, allow_reinvite, fee_cents, payment_link, venmo_id, zelle_id";

interface EventRow {
  id: string;
  creator_id: string;
  title: string | null;
  event_time: string | null;
  location: string | null;
  note: string | null;
  source_url: string | null;
  summary: string | null;
  category: string | null;
  starts_at: string | null;
  expires_at: string | null;
  opens_at: string | null;
  allow_reinvite: boolean | null;
  fee_cents: number | null;
  payment_link: string | null;
  venmo_id: string | null;
  zelle_id: string | null;
}

type Admin = ReturnType<typeof createAdminClient>;

/** Prettify an email local-part: "ada.lovelace" → "Ada Lovelace". */
function nameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? email;
  return (
    local
      .split(/[._-]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ") || email
  );
}

/** Display handle for a user: "@username" when set, else a name from email. */
async function profileName(admin: Admin, userId: string): Promise<string> {
  const { data } = await admin
    .from("profiles")
    .select("username, email")
    .eq("id", userId)
    .maybeSingle();
  if (data?.username) return `@${data.username}`;
  return nameFromEmail(data?.email ?? "A friend");
}

/** Resolve "@username" / email inputs to profile ids. */
async function resolveRecipients(
  admin: Admin,
  raws: string[],
): Promise<{ ids: string[]; notFound: string[] }> {
  const cleaned = Array.from(
    new Set(raws.map((r) => r.trim()).filter(Boolean)),
  );
  const emails: string[] = [];
  const usernames: string[] = [];
  const rawToKey = new Map<string, { kind: "email" | "username"; key: string }>();
  for (const raw of cleaned) {
    if (raw.includes("@") && raw.includes(".") && !raw.startsWith("@")) {
      const key = raw.toLowerCase();
      emails.push(key);
      rawToKey.set(raw, { kind: "email", key });
    } else {
      const key = normalizeUsername(raw);
      usernames.push(key);
      rawToKey.set(raw, { kind: "username", key });
    }
  }

  const byEmail = new Map<string, string>();
  const byUsername = new Map<string, string>();
  if (emails.length) {
    const { data } = await admin.from("profiles").select("id, email").in("email", emails);
    for (const p of data ?? []) byEmail.set(String(p.email).toLowerCase(), p.id as string);
  }
  if (usernames.length) {
    const { data } = await admin.from("profiles").select("id, username").in("username", usernames);
    for (const p of data ?? []) byUsername.set(String(p.username).toLowerCase(), p.id as string);
  }

  const ids = new Set<string>();
  const notFound: string[] = [];
  for (const raw of cleaned) {
    const m = rawToKey.get(raw)!;
    const id = m.kind === "email" ? byEmail.get(m.key) : byUsername.get(m.key);
    if (id) ids.add(id);
    else notFound.push(raw);
  }
  return { ids: Array.from(ids), notFound };
}

/** Denormalized invite content copied onto each attendee's card. */
function buildInviteContent(a: {
  event: EventRow;
  senderName: string;
  hostName: string;
}): Record<string, string> {
  const e = a.event;
  const c: Record<string, string> = {
    senderName: a.senderName,
    hostId: e.creator_id,
    hostName: a.hostName,
    eventTime: e.event_time ?? "",
    allowReinvite: e.allow_reinvite ? "true" : "false",
  };
  if (e.starts_at) c.startsAt = e.starts_at;
  if (e.location) c.location = e.location;
  if (e.note) c.note = e.note;
  if (e.source_url) c.sourceUrl = e.source_url;
  if (e.summary) c.summary = e.summary;
  if (e.category) c.category = e.category;
  if (e.expires_at) c.expiresAt = e.expires_at;
  if (e.opens_at) c.opensAt = e.opens_at;
  if (e.fee_cents != null) c.fee = String(e.fee_cents);
  if (e.payment_link) c.paymentLink = e.payment_link;
  if (e.venmo_id) c.venmoId = e.venmo_id;
  if (e.zelle_id) c.zelleId = e.zelle_id;
  return c;
}

export interface InviteResult {
  ok: boolean;
  sent?: number;
  notFound?: string[];
  error?: string;
  eventId?: string;
}

/**
 * Invite friends to an event. Two modes:
 *  - `sourceCardId`: PROMOTE a discovered/personal card into a shared event you
 *    host (creates the `events` row from the card, preserving its source link +
 *    countdown, and converts the card into your editable host copy).
 *  - `eventId`: invite MORE people to an existing event (host always; a guest
 *    only when the host enabled `allow_reinvite`).
 * Fan-out uses the service role to write rows the recipients own.
 */
export async function inviteToEvent(input: {
  sourceCardId?: string;
  eventId?: string;
  recipients: string[];
  allowReinvite?: boolean;
  note?: string;
  /** Allow zero recipients — used to turn a personal item into a shareable event (for its link). */
  allowEmpty?: boolean;
}): Promise<InviteResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const { actorId } = actor;

  const admin = createAdminClient();
  const { ids: recipientIds, notFound } = await resolveRecipients(admin, input.recipients);

  let event: EventRow | null = null;

  if (input.eventId) {
    const { data } = await admin.from("events").select(EVENT_COLS).eq("id", input.eventId).maybeSingle();
    event = (data as EventRow) ?? null;
    if (!event) return { ok: false, error: "That event no longer exists." };
    if (event.creator_id !== actorId) {
      if (!event.allow_reinvite)
        return { ok: false, error: "The host hasn't allowed guests to invite others." };
      const { data: mine } = await admin
        .from("cards")
        .select("id")
        .eq("event_id", event.id)
        .eq("user_id", actorId)
        .limit(1);
      if (!mine || mine.length === 0)
        return { ok: false, error: "Only people on the guest list can invite others." };
    }
  } else if (input.sourceCardId) {
    const { data: card } = await admin
      .from("cards")
      .select("id, type, title, content, event_id, user_id")
      .eq("id", input.sourceCardId)
      .maybeSingle();
    if (!card || card.user_id !== actorId)
      return { ok: false, error: "Couldn't find that item on your calendar." };

    if (card.event_id) {
      const { data } = await admin.from("events").select(EVENT_COLS).eq("id", card.event_id).maybeSingle();
      event = (data as EventRow) ?? null;
    }

    if (!event) {
      // Build the event from the source card, preserving its details + link.
      const c = (card.content ?? {}) as Record<string, string | null>;
      const title = card.title ?? c.eventTitle ?? "Event";
      const eventTime = c.eventTime ?? c.time ?? c.windowLabel ?? "";
      const { data: created, error: evErr } = await admin
        .from("events")
        .insert({
          creator_id: actorId,
          title,
          event_time: eventTime,
          location: c.location ?? null,
          note: c.note ?? c.details ?? null,
          source_url: c.actionUrl ?? c.sourceUrl ?? null,
          summary: c.summary ?? null,
          category: c.category ?? null,
          starts_at: c.startsAt ?? c.opensAt ?? null,
          expires_at: c.expiresAt ?? null,
          opens_at: c.opensAt ?? null,
          allow_reinvite: !!input.allowReinvite,
        })
        .select(EVENT_COLS)
        .single();
      if (evErr || !created) return { ok: false, error: evErr?.message ?? "Couldn't create the event." };
      event = created as EventRow;

      // Convert the source card into the host's (editable) event copy.
      const hostName = await profileName(admin, actorId);
      const hostContent = buildInviteContent({ event, senderName: hostName, hostName });
      await admin
        .from("cards")
        .update({ type: "social_invite", title, content: hostContent, status: "accepted", event_id: event.id })
        .eq("id", card.id);
    } else if (event.creator_id === actorId && typeof input.allowReinvite === "boolean") {
      await admin.from("events").update({ allow_reinvite: input.allowReinvite }).eq("id", event.id);
      event.allow_reinvite = input.allowReinvite;
    }
  } else {
    return { ok: false, error: "Nothing to invite to." };
  }

  if (recipientIds.length === 0 && input.allowEmpty) {
    revalidatePath("/calendar");
    return { ok: true, sent: 0, notFound, eventId: event.id };
  }
  if (recipientIds.length === 0) {
    return {
      ok: false,
      error: notFound.length ? `No one matched: ${notFound.join(", ")}` : "Add at least one person.",
      notFound,
      eventId: event.id,
    };
  }

  // Don't invite the host or anyone who already holds this event.
  const { data: existing } = await admin.from("cards").select("user_id").eq("event_id", event.id);
  const already = new Set((existing ?? []).map((r) => r.user_id as string));
  const targets = recipientIds.filter((id) => id !== event!.creator_id && !already.has(id));

  const inviterName = await profileName(admin, actorId);
  const hostName =
    event.creator_id === actorId ? inviterName : await profileName(admin, event.creator_id);
  const content = buildInviteContent({ event, senderName: inviterName, hostName });
  const note = input.note?.trim().slice(0, 2000) || "";
  // A note with the invite is PRIVATE: a thread only the inviter and each invitee see.
  if (note) content.privateNote = "true";

  if (targets.length > 0) {
    const rows = targets.map((rid) => ({
      user_id: rid,
      sender_id: actorId,
      type: "social_invite",
      title: event!.title,
      content,
      status: "pending",
      event_id: event!.id,
    }));
    const { data: inserted, error } = await admin.from("cards").insert(rows).select("id");
    if (error) return { ok: false, error: error.message };
    if (note) {
      const { error: noteErr } = await admin
        .from("event_comments")
        .insert(targets.map((rid) => ({ event_id: event!.id, author_id: actorId, body: note, private_to: rid })));
      if (noteErr) {
        // Before migration 0044: fall back to the note riding on the card itself.
        const fallback: Record<string, string> = { ...content, note };
        delete fallback.privateNote;
        const ids = (inserted ?? []).map((r) => r.id as string);
        if (ids.length) await admin.from("cards").update({ content: fallback }).in("id", ids);
      }
    }
  }

  // A note to someone ALREADY on the plan still reaches them, as a private thread.
  const alreadyThere = note
    ? recipientIds.filter((id) => id !== actorId && id !== event!.creator_id && already.has(id))
    : [];
  if (alreadyThere.length) {
    const { error: noteErr } = await admin
      .from("event_comments")
      .insert(alreadyThere.map((rid) => ({ event_id: event!.id, author_id: actorId, body: note, private_to: rid })));
    if (!noteErr) {
      const { data: theirs } = await admin
        .from("cards")
        .select("id, content")
        .eq("event_id", event.id)
        .eq("type", "social_invite")
        .in("user_id", alreadyThere);
      for (const c of theirs ?? []) {
        const prev = (c.content ?? {}) as Record<string, string>;
        if (prev.privateNote === "true") continue;
        // (Today shows the thread with whoever sent their invite; others' notes live on the plan page.)
        await admin.from("cards").update({ content: { ...prev, privateNote: "true" } }).eq("id", c.id as string);
      }
    }
  }

  revalidatePath("/today");
  revalidatePath("/calendar");
  return { ok: true, sent: targets.length, notFound, eventId: event.id };
}

/**
 * Open a personal calendar item on the full event page: promotes it into an
 * event you host (no guests yet) the first time, then returns its id.
 */
export async function openAsEvent(cardId: string): Promise<{ ok: boolean; eventId?: string; error?: string }> {
  const res = await inviteToEvent({ sourceCardId: cardId, recipients: [], allowEmpty: true });
  if (!res.ok || !res.eventId) return { ok: false, error: res.error ?? "Couldn't open that item." };
  return { ok: true, eventId: res.eventId };
}

export interface UpdateHostResult {
  ok: boolean;
  error?: string;
  when?: string;
  startsAt?: string | null;
}

/**
 * Host-only edit of an event. Updates the `events` row, propagates the new
 * details onto every attendee's card copy IN PLACE (silent calendar sync), and
 * drops an `event_update` "details updated" card on top of each guest's Today.
 */
export async function updateHostEvent(input: {
  eventId: string;
  title: string;
  whenText: string;
  startsAt?: string;
  hasTime?: boolean;
  location?: string;
  note?: string;
  /** Participation fee in integer cents, or null to clear it. */
  feeCents?: number | null;
  paymentLink?: string;
  venmoId?: string;
  zelleId?: string;
  /** End time (ISO) kept on each card; null clears it, undefined leaves it. */
  endsAt?: string | null;
}): Promise<UpdateHostResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const { actorId } = actor;

  const title = input.title.trim();
  const whenText = input.whenText.trim();
  if (!title) return { ok: false, error: "Give it a title." };
  if (!whenText && !input.startsAt) return { ok: false, error: "Add a date or time." };

  const admin = createAdminClient();
  const { data: eventData } = await admin.from("events").select(EVENT_COLS).eq("id", input.eventId).maybeSingle();
  const event = (eventData as EventRow) ?? null;
  if (!event) return { ok: false, error: "That event no longer exists." };
  if (event.creator_id !== actorId) return { ok: false, error: "Only the host can edit this event." };

  const tz = await serverTimeZone();
  let when = whenText;
  let startsAt: string | null = null;
  if (input.startsAt) {
    startsAt = input.startsAt;
    // Callers that send startsAt also send its fresh label (which may carry an end time).
    when = whenText || formatWhen(input.startsAt, tz, !!input.hasTime);
  } else {
    try {
      const parsed = (await guardedWhen(actorId, whenText, tz));
      if (parsed[0]) {
        startsAt = parsed[0].startsAt ?? null;
        when = startsAt ? formatWhen(startsAt, tz, parsed[0].hasTime) : parsed[0].when || whenText;
      }
    } catch {
      // keep raw text
    }
  }

  const loc = input.location?.trim() || null;
  const note = input.note?.trim() || null;
  const feeCents = input.feeCents ?? null;
  const paymentLink = input.paymentLink?.trim() || null;
  const venmoId = input.venmoId?.trim().replace(/^@/, "") || null;
  const zelleId = input.zelleId?.trim() || null;

  // What guests would notice — drives the "updated" note on their Today.
  const changes: string[] = [];
  if ((event.title ?? "") !== title) changes.push("New name");
  const ts = (v: string | null) => (v ? Date.parse(v) : null);
  if (ts(event.starts_at) !== ts(startsAt) || (event.event_time ?? "") !== when) changes.push("New time");
  if ((event.location ?? null) !== loc) changes.push("New place");
  if ((event.note ?? null) !== note) changes.push("New note");
  if ((event.fee_cents ?? null) !== feeCents) changes.push("Fee changed");

  await admin
    .from("events")
    .update({
      title,
      event_time: when,
      starts_at: startsAt,
      location: loc,
      note,
      fee_cents: feeCents,
      payment_link: paymentLink,
      venmo_id: venmoId,
      zelle_id: zelleId,
    })
    .eq("id", input.eventId);

  const hostName = await profileName(admin, actorId);

  // Silent in-place sync of every attendee's card.
  const { data: cards } = await admin
    .from("cards")
    .select("id, user_id, content, status, type")
    .eq("event_id", input.eventId)
    .neq("type", "event_update");
  // A draft (a Find a time group chat) becomes a real plan once it has a date.
  let published = false;
  for (const card of cards ?? []) {
    const prev = ((card.content ?? {}) as Record<string, string | null>) ?? {};
    const content: Record<string, string | null> = { ...prev, eventTime: when, hostName };
    if (startsAt && prev.draft === "true") {
      delete content.draft;
      published = true;
    }
    if (startsAt) content.startsAt = startsAt;
    else delete content.startsAt;
    if (loc) content.location = loc;
    else delete content.location;
    if (note) content.note = note;
    else delete content.note;
    if (feeCents != null) content.fee = String(feeCents);
    else delete content.fee;
    if (paymentLink) content.paymentLink = paymentLink;
    else delete content.paymentLink;
    if (venmoId) content.venmoId = venmoId;
    else delete content.venmoId;
    if (zelleId) content.zelleId = zelleId;
    else delete content.zelleId;
    if (input.endsAt !== undefined) {
      if (input.endsAt) content.endsAt = input.endsAt;
      else delete content.endsAt;
    }
    await admin.from("cards").update({ title, content }).eq("id", card.id as string);
  }

  if (published) {
    const ids = (cards ?? [])
      .filter((c) => c.user_id !== actorId && c.status !== "dismissed" && c.type === "social_invite")
      .map((c) => c.user_id as string);
    if (ids.length)
      notify(ids, {
        title: `It's a plan: ${title}`,
        body: `${when} · are you in?`,
        url: `/event/${input.eventId}`,
        tag: `invite-${input.eventId}`,
        answerEventId: input.eventId,
      });
  }

  // Nothing guests would see changed (e.g. only the end time / pay handles):
  // keep it silent.
  if (changes.length === 0) {
    revalidatePath("/today");
    revalidatePath("/calendar");
    return { ok: true, when, startsAt };
  }

  // Re-surface on Today for guests (not the host). Clear stale updates first so
  // repeated edits don't stack.
  // One rolling note per guest: quick back-to-back edits replace the last
  // one instead of stacking. No guests yet → nothing is sent.
  const guestIds = (cards ?? [])
    .filter((c) => c.status !== "dismissed")
    .map((c) => c.user_id as string)
    .filter((id) => id !== actorId);
  await admin
    .from("cards")
    .delete()
    .eq("event_id", input.eventId)
    .eq("type", "event_update")
    .eq("status", "pending")
    // Announcements and team nudges are their own cards — an edit doesn't replace them.
    .is("content->>announce", null)
    .is("content->>nudge", null);
  if (guestIds.length) {
    const updateRows = guestIds.map((rid) => {
      const content: Record<string, string> = {
        hostName,
        eventTitle: title,
        eventTime: when,
        changeSummary: changes.length === 1 ? changes[0] : "Details updated",
      };
      if (loc) content.location = loc;
      return {
        user_id: rid,
        sender_id: actorId,
        type: "event_update",
        title,
        content,
        status: "pending",
        event_id: input.eventId,
      };
    });
    await admin.from("cards").insert(updateRows);
  }

  revalidatePath("/today");
  revalidatePath("/calendar");
  return { ok: true, when, startsAt };
}

export interface ToggleReinviteResult {
  ok: boolean;
  error?: string;
  allow?: boolean;
}

/** Host-only: allow / disallow guests inviting others; propagate to cards. */
export async function toggleReinvite(input: {
  eventId: string;
  allow: boolean;
}): Promise<ToggleReinviteResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const { actorId } = actor;

  const admin = createAdminClient();
  const { data: event } = await admin.from("events").select("id, creator_id").eq("id", input.eventId).maybeSingle();
  if (!event) return { ok: false, error: "That event no longer exists." };
  if ((event.creator_id as string) !== actorId)
    return { ok: false, error: "Only the host can change this." };

  await admin.from("events").update({ allow_reinvite: input.allow }).eq("id", input.eventId);

  const { data: cards } = await admin.from("cards").select("id, content").eq("event_id", input.eventId);
  for (const card of cards ?? []) {
    const prev = ((card.content ?? {}) as Record<string, string | null>) ?? {};
    await admin
      .from("cards")
      .update({ content: { ...prev, allowReinvite: input.allow ? "true" : "false" } })
      .eq("id", card.id as string);
  }

  revalidatePath("/calendar");
  return { ok: true, allow: input.allow };
}

export interface FeePaidResult {
  ok: boolean;
  error?: string;
}

/**
 * The manual "I've paid" tap. Records payment confirmation on the caller's OWN
 * invite card (content.feePaid) — no real money is moved. RLS confines the write
 * to a card the active persona owns.
 */
export async function setFeePaid(cardId: string, paid: boolean): Promise<FeePaidResult> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const { supabase, actorId } = actor;

  const { data: card, error: readErr } = await supabase
    .from("cards")
    .select("content")
    .eq("id", cardId)
    .eq("user_id", actorId)
    .maybeSingle();
  if (readErr) return { ok: false, error: readErr.message };
  if (!card) return { ok: false, error: "Couldn't find that invite." };

  const prev = (card.content ?? {}) as Record<string, string | null>;
  const content = { ...prev, feePaid: paid ? "true" : "false" };

  const { error } = await supabase
    .from("cards")
    .update({ content })
    .eq("id", cardId)
    .eq("user_id", actorId);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/today");
  revalidatePath("/calendar");
  return { ok: true };
}

/** How many people besides the host are on a plan (going or still invited). */
export async function planGuestCount(eventId: string): Promise<number> {
  const actor = await getActor();
  if (!actor) return 0;
  const admin = createAdminClient();
  const { data: ev } = await admin.from("events").select("creator_id").eq("id", eventId).maybeSingle();
  if (!ev) return 0;
  const { count } = await admin
    .from("cards")
    .select("id", { count: "exact", head: true })
    .eq("event_id", eventId)
    .eq("type", "social_invite")
    .neq("user_id", ev.creator_id as string)
    .in("status", ["pending", "accepted", "saved"]);
  return count ?? 0;
}

/**
 * Host-only: cancel a plan for everyone. Takes it off every calendar (and any
 * unanswered invite), and leaves each guest a "Plan canceled" note on Today.
 */
export async function cancelEvent(eventId: string): Promise<{ ok: boolean; error?: string; notified?: number }> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const { actorId } = actor;

  const admin = createAdminClient();
  const { data: eventData } = await admin.from("events").select(EVENT_COLS).eq("id", eventId).maybeSingle();
  const event = (eventData as EventRow) ?? null;
  if (!event) return { ok: false, error: "That plan no longer exists." };
  if (event.creator_id !== actorId) return { ok: false, error: "Only the host can cancel this plan." };

  const { data: cards } = await admin
    .from("cards")
    .select("id, user_id, status")
    .eq("event_id", eventId)
    .eq("type", "social_invite");
  const guestIds = [
    ...new Set(
      (cards ?? [])
        .filter((c) => c.user_id !== actorId && c.status !== "dismissed")
        .map((c) => c.user_id as string),
    ),
  ];

  // Off every calendar / inbox, host's included.
  await admin.from("cards").update({ status: "dismissed" }).eq("event_id", eventId).eq("type", "social_invite");
  // Team schedules + calendar feeds skip canceled events (column from 0043; ignored before it runs).
  await admin.from("events").update({ canceled_at: new Date().toISOString() }).eq("id", eventId);
  // Any unread "details updated" notes are moot now.
  await admin.from("cards").delete().eq("event_id", eventId).eq("type", "event_update").eq("status", "pending");

  if (guestIds.length) {
    const hostName = await profileName(admin, actorId);
    const content: Record<string, string> = {
      hostName,
      eventTitle: event.title ?? "Plan",
      eventTime: event.event_time ?? "",
      changeSummary: "Plan canceled",
      canceled: "true",
    };
    await admin.from("cards").insert(
      guestIds.map((rid) => ({
        user_id: rid,
        sender_id: actorId,
        type: "event_update",
        title: event.title ?? "Plan",
        content,
        status: "pending",
        event_id: eventId,
      })),
    );
  }

  revalidatePath("/today");
  revalidatePath("/calendar");
  revalidatePath("/inbox");
  return { ok: true, notified: guestIds.length };
}

/**
 * Host-only: set (or remove, with null) the plan's guest limit and whether a
 * waitlist opens when it's full. Raising or removing the limit moves people in
 * off the waitlist right away.
 */
export async function setEventCapacity(
  eventId: string,
  capacity: number | null,
  waitlist: boolean,
): Promise<{ ok: boolean; error?: string; promoted?: number }> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "You're not signed in." };
  const admin = createAdminClient();
  const { data: ev } = await admin.from("events").select("creator_id").eq("id", eventId).maybeSingle();
  if (!ev) return { ok: false, error: "That plan no longer exists." };
  if (ev.creator_id !== actor.actorId) return { ok: false, error: "Only the host can set a guest limit." };

  const cap = capacity === null ? null : Math.floor(capacity);
  if (cap !== null && (!Number.isFinite(cap) || cap < 1)) return { ok: false, error: "Pick at least 1 spot." };
  const info = await capInfo(admin, eventId);
  if (cap !== null && cap < info.going)
    return { ok: false, error: `${info.going} people are already going — pick ${info.going} or more.` };

  const { error } = await admin.from("events").update({ capacity: cap, waitlist }).eq("id", eventId);
  if (error) return { ok: false, error: /capacity|waitlist/i.test(error.message) ? NEEDS_0041 : error.message };

  const promoted = await promoteFromWaitlist(admin, eventId);
  revalidatePath("/calendar");
  revalidatePath("/today");
  return { ok: true, promoted };
}

/** A typed "when" → date, through the same screen and hourly limit as adding a plan. [] = keep the raw text. */
async function guardedWhen(userId: string, text: string, tz: string) {
  const r = await guardedParse(userId, text, { tz, multiple: false });
  return r.ok ? r.events : [];
}
