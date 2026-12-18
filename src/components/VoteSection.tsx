"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, Check, Link2, Loader2, Lock, Plus, Route, Trash2, X } from "lucide-react";
import { addVoteOption, createVote, deleteVote, pickVoteOption, removeVoteOption, toggleBallot } from "@/app/vote-actions";
import { hostOf, MAX_OPTION, MAX_QUESTION, type Vote, type VoteOption } from "@/lib/vote";
import { Faces } from "./trip/bits";

const CARD = "rounded-[18px] bg-white shadow-[0_8px_24px_rgba(80,50,35,0.07)]";

/**
 * A plan's votes: "Where are we staying?" with options anyone types in or pastes
 * a link for. Tap to pick (as many as work for you); everyone sees the counts.
 */
export function VoteSection({
  eventId,
  votes,
  me,
  isHost,
  whenOnly = false,
  canStart = true,
}: {
  eventId: string;
  votes: Vote[];
  me: string;
  isHost: boolean;
  /** The plan's "When works?" on its own, at the top of the page (no Start a vote). */
  whenOnly?: boolean;
  /** Show "Start a vote" (off on the plan page: votes start in chat). */
  canStart?: boolean;
}) {
  const [starting, setStarting] = useState(false);
  if (whenOnly)
    return votes.length ? (
      <section className="space-y-2.5">
        {votes.map((v) => (
          <VoteCard key={v.id} eventId={eventId} vote={v} me={me} canDecide={isHost || v.by === me} isHost={isHost} />
        ))}
      </section>
    ) : null;
  // No votes yet: one quiet button, not a whole empty section.
  if (!votes.length && !starting && !canStart) return null;
  if (!votes.length && !starting)
    return (
      <button
        type="button"
        onClick={() => setStarting(true)}
        className="flex h-12 w-full items-center justify-center gap-1.5 rounded-[16px] border-[1.5px] border-dashed border-neutral-300 text-[15px] font-semibold text-fuchsia-800 transition hover:bg-white/60"
      >
        <Plus className="h-4 w-4" strokeWidth={2.6} /> Start a vote
      </button>
    );
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[18px] font-bold tracking-tight text-neutral-900">{votes.length > 1 ? "Votes" : "Vote"}</h2>
        {!starting && canStart && (
          <button
            type="button"
            onClick={() => setStarting(true)}
            className="inline-flex h-9 items-center gap-1 rounded-full px-3 text-[14px] font-semibold text-fuchsia-800 transition hover:bg-fuchsia-50"
          >
            <Plus className="h-4 w-4" strokeWidth={2.6} /> Start a vote
          </button>
        )}
      </div>
      {starting && <NewVote eventId={eventId} onDone={() => setStarting(false)} />}
      {votes.map((v) => (
        <VoteCard key={v.id} eventId={eventId} vote={v} me={me} canDecide={isHost || v.by === me} isHost={isHost} />
      ))}
    </section>
  );
}

export function NewVote({ eventId, onDone, onCreated }: { eventId: string; onDone: () => void; onCreated?: () => void }) {
  const router = useRouter();
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = "w-full rounded-xl bg-neutral-100 px-3 py-2.5 text-[15px] text-neutral-900 outline-none focus:ring-2 focus:ring-fuchsia-200";

  async function start() {
    setBusy(true);
    setError(null);
    const res = await createVote({ eventId, question, options });
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Couldn't start the vote.");
    onDone();
    if (onCreated) onCreated();
    else router.refresh();
  }

  return (
    <div className={`${CARD} space-y-3 p-4`}>
      <label className="block space-y-1.5">
        <span className="text-[13px] font-semibold text-neutral-600">Question</span>
        <input autoFocus value={question} maxLength={MAX_QUESTION} onChange={(e) => setQuestion(e.target.value)} className={field} />
      </label>
      <div className="space-y-1.5">
        <span className="block text-[13px] font-semibold text-neutral-600">Options · text or a link</span>
        {options.map((o, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              value={o}
              maxLength={MAX_OPTION}
              aria-label={`Option ${i + 1}`}
              onChange={(e) => setOptions(options.map((x, k) => (k === i ? e.target.value : x)))}
              onKeyDown={(e) => e.key === "Enter" && i === options.length - 1 && o.trim() && setOptions([...options, ""])}
              className={field}
            />
            {options.length > 1 && (
              <button
                type="button"
                aria-label={`Remove option ${i + 1}`}
                onClick={() => setOptions(options.filter((_, k) => k !== i))}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-neutral-400 hover:bg-neutral-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setOptions([...options, ""])}
          className="inline-flex items-center gap-1 pt-1 text-[14px] font-semibold text-fuchsia-800"
        >
          <Plus className="h-4 w-4" strokeWidth={2.6} /> Another option
        </button>
      </div>
      {error && <p className="text-[13px] font-medium text-rose-600">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onDone} disabled={busy} className="h-10 rounded-xl px-4 text-[14px] font-semibold text-neutral-600 hover:bg-neutral-100">
          Cancel
        </button>
        <button
          type="button"
          onClick={start}
          disabled={busy || !question.trim()}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-fuchsia-700 px-4 text-[14px] font-semibold text-white transition hover:bg-fuchsia-800 disabled:opacity-50"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          Start vote
        </button>
      </div>
    </div>
  );
}

export function VoteCard({
  eventId,
  vote,
  me,
  canDecide,
  isHost,
  onChanged,
  planLabel,
  onMakeTrip,
}: {
  eventId: string;
  vote: Vote;
  me: string;
  canDecide: boolean;
  isHost: boolean;
  /** In a chat: reload the chat instead of refreshing the page. */
  onChanged?: () => void;
  /** In a chat, once the time vote is decided, the host's next step: "Make it a plan" / "Update the plan's time". */
  planLabel?: string;
  /** Not a plan yet: it can also become a trip (pick its first and last day). */
  onMakeTrip?: () => void;
}) {
  const router = useRouter();
  // Taps show at once; the fresh counts replace them when they arrive.
  const [flip, setFlip] = useState<Record<string, boolean>>({});
  const [gone, setGone] = useState<string[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sig = vote.options.map((o) => `${o.id}:${o.voters.length}`).join() + vote.picked;
  useEffect(() => {
    setFlip({});
    setGone([]);
  }, [sig]);

  const decided = vote.picked;
  const opts = vote.options
    .filter((o) => !gone.includes(o.id))
    .map((o) => {
      const was = o.voters.some((p) => p.id === me);
      const mine = flip[o.id] === undefined ? was : flip[o.id];
      const voters = mine === was ? o.voters : mine ? [...o.voters, { id: me, name: "You" }] : o.voters.filter((p) => p.id !== me);
      return { ...o, mine, voters };
    });
  const people = new Set(opts.flatMap((o) => o.voters.map((p) => p.id))).size;
  const top = Math.max(0, ...opts.map((o) => o.voters.length));
  const leader = top > 0 ? opts.filter((o) => o.voters.length === top) : [];

  async function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError(null);
    const res = await fn();
    setBusy(false);
    if (!res.ok) setError(res.error ?? "Something went wrong.");
    if (onChanged) onChanged();
    else router.refresh();
  }
  function tap(o: VoteOption & { mine: boolean }) {
    if (decided) return;
    setFlip((f) => ({ ...f, [o.id]: !o.mine }));
    run(() => toggleBallot({ eventId, voteId: vote.id, optionId: o.id }));
  }
  async function add() {
    const text = (adding ?? "").trim();
    setAdding(null);
    if (!text) return;
    run(() => addVoteOption({ eventId, voteId: vote.id, text }));
  }

  return (
    <div className={`${CARD} p-3.5`}>
      <div className="mb-1 flex items-start gap-2 px-0.5">
        <div className="min-w-0 flex-1">
          <p className="break-words text-[16px] font-bold leading-snug text-neutral-900">{vote.question}</p>
          <p className="text-[12.5px] text-neutral-500">
            {decided ? "Decided" : people === 0 ? "No votes yet" : `${people} voted`} · by {vote.by === me ? "you" : vote.byName}
          </p>
        </div>
        {busy && <Loader2 className="mt-1 h-4 w-4 shrink-0 animate-spin text-neutral-400" />}
        {canDecide && (
          <button
            type="button"
            aria-label="Delete vote"
            onClick={() => run(() => deleteVote({ eventId, voteId: vote.id }))}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-300 hover:bg-neutral-100 hover:text-rose-700"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="space-y-2 pt-1.5">
        {opts.map((o) => {
          const pct = people ? Math.round((o.voters.length / people) * 100) : 0;
          const won = decided === o.id;
          const lit = won || (!decided && o.mine);
          const canRemove = !decided && (o.by === me || canDecide || isHost);
          return (
            <div
              key={o.id}
              className={`relative overflow-hidden rounded-[14px] border-[1.5px] bg-white ${
                lit ? "border-fuchsia-700" : "border-neutral-200"
              } ${decided && !won ? "opacity-55" : ""}`}
            >
              <div
                aria-hidden
                className={`absolute inset-y-0 left-0 transition-[width] duration-300 ${lit ? "bg-fuchsia-100" : "bg-neutral-100"}`}
                style={{ width: `${pct}%` }}
              />
              <div className="relative flex items-center gap-2.5 py-2.5 pl-3 pr-2.5">
                <button
                  type="button"
                  onClick={() => tap(o)}
                  disabled={!!decided}
                  aria-pressed={o.mine}
                  aria-label={`${o.label || hostOf(o.url ?? "")}${o.mine ? ", your pick" : ""}`}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left disabled:cursor-default"
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                      lit ? "border-fuchsia-700 bg-fuchsia-700 text-white" : "border-neutral-300"
                    }`}
                  >
                    {won ? <Lock className="h-3 w-3" strokeWidth={2.6} /> : lit ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] font-semibold text-neutral-900">{o.label || hostOf(o.url ?? "")}</span>
                  </span>
                </button>
                {o.url && (
                  <a
                    href={o.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${hostOf(o.url)}`}
                    className="flex h-8 shrink-0 items-center gap-1 rounded-lg px-1.5 text-[12px] font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span className="max-w-[90px] truncate">{hostOf(o.url)}</span>
                  </a>
                )}
                <Faces people={o.voters} size={20} />
                <span className={`w-5 shrink-0 text-right text-[15px] font-extrabold ${lit ? "text-fuchsia-800" : "text-neutral-500"}`}>
                  {o.voters.length}
                </span>
                {canRemove && (
                  <button
                    type="button"
                    aria-label={`Remove ${o.label || hostOf(o.url ?? "")}`}
                    onClick={() => {
                      setGone((g) => [...g, o.id]);
                      run(() => removeVoteOption({ eventId, voteId: vote.id, optionId: o.id }));
                    }}
                    className="-mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-neutral-300 hover:bg-neutral-100 hover:text-rose-700"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {!decided &&
          (adding !== null ? (
            <div className="flex items-center gap-2 rounded-[14px] border-[1.5px] border-fuchsia-700 bg-white py-1.5 pl-3 pr-1.5">
              <input
                autoFocus
                value={adding}
                maxLength={MAX_OPTION}
                aria-label="New option: text or a link"
                onChange={(e) => setAdding(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") add();
                  if (e.key === "Escape") setAdding(null);
                }}
                onBlur={add}
                className="min-w-0 flex-1 bg-transparent py-1 text-[15px] text-neutral-900 outline-none"
              />
              <button
                type="button"
                aria-label="Add"
                onMouseDown={(e) => e.preventDefault()}
                onClick={add}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fuchsia-700 text-white"
              >
                <Check className="h-4 w-4" strokeWidth={2.8} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAdding("")}
              className="flex w-full items-center gap-2 rounded-[14px] border-[1.5px] border-dashed border-neutral-300 px-3 py-2.5 text-[14px] font-semibold text-fuchsia-800 transition hover:bg-fuchsia-50/50"
            >
              <Plus className="h-4 w-4" strokeWidth={2.6} /> Add an option, a link, anything
            </button>
          ))}
      </div>

      {error && <p className="mt-2 px-0.5 text-[13px] font-medium text-rose-600">{error}</p>}

      {decided && vote.kind === "when" && isHost && planLabel && (
        <div className="mt-2.5 space-y-2 rounded-[14px] bg-fuchsia-50 p-3">
          <p className="text-[14px] font-bold text-neutral-900">
            Decided: {vote.options.find((o) => o.id === decided)?.label ?? ""}
          </p>
          <div className={onMakeTrip ? "grid grid-cols-2 gap-2" : ""}>
            <Link
              href={`/event/${eventId}?edit=1&when=1`}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-fuchsia-700 text-[14px] font-bold text-white"
            >
              <CalendarCheck className="h-4 w-4" /> {planLabel}
            </Link>
            {onMakeTrip && (
              <button
                type="button"
                onClick={onMakeTrip}
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-white text-[14px] font-bold text-fuchsia-800 ring-1 ring-fuchsia-200"
              >
                <Route className="h-4 w-4" /> Make it a trip
              </button>
            )}
          </div>
        </div>
      )}

      {canDecide &&
        (decided ? (
          <button
            type="button"
            onClick={() => run(() => pickVoteOption({ eventId, voteId: vote.id, optionId: null }))}
            className="mt-2.5 px-0.5 text-[13px] font-semibold text-neutral-500 hover:text-neutral-900"
          >
            Reopen vote
          </button>
        ) : (
          leader.length === 1 && (
            <button
              type="button"
              onClick={async () => {
                await run(() => pickVoteOption({ eventId, voteId: vote.id, optionId: leader[0].id }));
                // A time vote decided on the plan page: set the real date and time next (in a chat, the button below does it).
                if (vote.kind === "when" && isHost && !planLabel) router.push(`/event/${eventId}?edit=1&when=1`, { scroll: true });
              }}
              className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-xl bg-neutral-900 px-3.5 text-[13px] font-semibold text-white transition hover:bg-neutral-700"
            >
              <Lock className="h-3.5 w-3.5" /> Lock in {leader[0].label || hostOf(leader[0].url ?? "")}
            </button>
          )
        ))}
    </div>
  );
}
