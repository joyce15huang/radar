// Shared attendee/roster shapes for the Calendar guest-faces UI.
// Populated server-side (see app/roster-actions.ts) and rendered by GuestFaces.

export type AttendeeStatus = "going" | "maybe" | "invited" | "declined" | "waitlist";

export interface Attendee {
  /** The attendee's user id. */
  id: string;
  /** Display handle: "@username" when set, else a name from their email. */
  name: string;
  status: AttendeeStatus;
  /** The event host (shown with an accent + crown). */
  isHost: boolean;
  /** Whether this attendee has tapped "I've paid" (only meaningful if hasFee). */
  feePaid: boolean;
  /** Their Instagram handle (no @), from their public profile. */
  instagram?: string;
  /** Display name from their profile, when set. */
  displayName?: string;
  /** Place in line (1-based) when on the waitlist. */
  position?: number;
}

export interface EventRoster {
  /** Confirmed attendees (RSVP'd "Going"), host first. */
  going: Attendee[];
  /** Not In yet: answered Maybe (status "maybe", listed first) or hasn't answered (pending). */
  invited: Attendee[];
  /** How many of `invited` said Maybe. */
  maybeCount?: number;
  goingCount: number;
  invitedCount: number;
  /** Said "Can't go". */
  declined: Attendee[];
  /** Said Going on a full plan — oldest first. */
  waitlist: Attendee[];
  waitlistCount: number;
  /** Guest limit (null = none). */
  capacity: number | null;
  /** The event charges a participation fee. */
  hasFee: boolean;
  /** How many attendees have confirmed payment. */
  paidCount: number;
}
