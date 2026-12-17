// Votes on a plan: types shared by the server loader, actions and the block on the page.
import type { Person } from "@/lib/trip";

export interface VoteOption {
  id: string;
  /** What people typed, without the link (the link shows as its own card). */
  label: string;
  url: string | null;
  by: string;
  voters: Person[];
}
export type VoteKind = "text" | "when";
export interface Vote {
  id: string;
  /** "when": the plan's time vote, shown first; locking it in leads to setting the time. */
  kind: VoteKind;
  question: string;
  /** When it was started: where it sits in the chat. */
  createdAt: string;
  by: string;
  byName: string;
  closesAt: string | null;
  picked: string | null;
  options: VoteOption[];
  /** Everyone who has picked at least one option. */
  voted: number;
}

export const MAX_QUESTION = 140;
export const MAX_OPTION = 200;
export const MAX_OPTIONS = 20;

const URL_RE = /https?:\/\/[^\s<>"']+/i;

/** Free text in, { label, url } out: the first link is pulled out to show as a card. */
export function splitOption(text: unknown): { label: string; url: string | null } | null {
  if (typeof text !== "string") return null;
  const t = text.replace(/\s+/g, " ").trim().slice(0, MAX_OPTION);
  if (!t) return null;
  const m = t.match(URL_RE);
  const url = m ? m[0].replace(/[).,;!?]+$/, "") : null;
  const label = url ? t.replace(m![0], "").replace(/\s+/g, " ").trim() : t;
  return { label, url };
}

/** The host from a link, for an option that is only a link. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
