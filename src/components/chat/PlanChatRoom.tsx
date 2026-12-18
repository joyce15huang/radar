"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { makeTrip } from "@/app/trip-actions";
import { clientTimeZone, localFromIso } from "@/lib/localDateTime";
import { NewVote, VoteCard } from "@/components/VoteSection";
import type { Vote } from "@/lib/vote";
import { deleteComment, postChat, sendPrivateNote } from "@/app/comment-actions";
import { readApi } from "@/lib/readApi";
import type { ChatView } from "@/lib/chat";
import { ChatRoom } from "./ChatRoom";
import { usePoll } from "./usePoll";

function closesLabel(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: d.getMinutes() ? "2-digit" : undefined })}`;
}

/** A plan's group chat, or (peer) your private notes with one person on it — full screen. */
export function PlanChatRoom({
  eventId,
  peer,
  title,
  subtitle,
  faces,
  me,
  isHost = false,
  draft = false,
}: {
  eventId: string;
  peer: string | null;
  title: string;
  subtitle: string;
  faces: { id: string; name: string }[];
  me: string;
  isHost?: boolean;
  /** Not a plan yet (Find a time): deciding the time leads to Make it a plan. */
  draft?: boolean;
}) {
  const [view, setView] = useState<ChatView | null>(null);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [startingVote, setStartingVote] = useState(false);
  const [tripSheet, setTripSheet] = useState(false);
  const load = useCallback(() => {
    readApi("getChat", eventId)
      .then((v) => {
        setView(v);
        if (v) void readApi("markChatRead", eventId, [peer ?? "group"]);
      })
      .catch(() => {});
    // Votes live in the group chat, woven in by when they started.
    if (!peer)
      readApi("getVotes", eventId)
        .then(setVotes)
        .catch(() => {});
  }, [eventId, peer]);
  usePoll(load);

  const thread = peer ? view?.privateThreads.find((t) => t.otherId === peer) : null;
  const messages = (peer ? thread?.messages : view?.messages) ?? [];
  const latest = view?.announcements[0];
  const read = peer
    ? view?.privateRead[peer]
      ? "Read"
      : null
    : view?.groupReadBy
      ? `Read by ${view.groupReadBy}`
      : null;

  return (
    <ChatRoom
      backHref="/chats"
      title={title}
      subtitle={subtitle}
      faces={faces}
      link={{ href: `/event/${eventId}`, label: "Plan" }}
      pinned={!peer && latest ? { author: latest.isMine ? "You" : latest.authorName, body: latest.body } : null}
      messages={messages}
      showNames={!peer}
      readLabel={read}
      systemLine={view && !view.closed && view.closesAt ? `This chat closes ${closesLabel(view.closesAt)}` : null}
      closed={!!view?.closed}
      empty={view ? (peer ? "Just the two of you." : "Sort out rides, gear and who’s bringing what here.") : undefined}
      placeholder={peer ? "Message" : "Message the group"}
      canAnnounce={!peer && !!view?.canAnnounce}
      extras={
        peer
          ? []
          : votes.map((v) => ({
              key: v.id,
              createdAt: v.createdAt,
              node: (
                <VoteCard
                  eventId={eventId}
                  vote={v}
                  me={me}
                  canDecide={isHost || v.by === me}
                  isHost={isHost}
                  onChanged={load}
                  planLabel={draft ? "Make it an event" : "Update the plan's time"}
                  onMakeTrip={draft && isHost ? () => setTripSheet(true) : undefined}
                />
              ),
            }))
      }
      onStartVote={peer || view?.closed ? undefined : () => setStartingVote(true)}
      overlay={
        tripSheet ? (
          <TripSheet eventId={eventId} onClose={() => setTripSheet(false)} />
        ) : startingVote ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35" onClick={() => setStartingVote(false)}>
            <div
              className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-linen p-3 pb-[calc(1rem+env(safe-area-inset-bottom))]"
              onClick={(e) => e.stopPropagation()}
            >
              <NewVote eventId={eventId} onDone={() => setStartingVote(false)} onCreated={load} />
            </div>
          </div>
        ) : null
      }
      onSend={async (body, imagePath, announce) => {
        const res = peer
          ? await sendPrivateNote(eventId, peer, body, imagePath)
          : await postChat(eventId, body, { announce, imagePath });
        if (!res.ok) return res.error ?? "Couldn't send.";
        load();
        return null;
      }}
      onDelete={
        peer
          ? undefined
          : async (id) => {
              await deleteComment(id);
              load();
            }
      }
    />
  );
}

/** Make it a trip: its first and last day. The group, chat and votes come along. */
function TripSheet({ eventId, onClose }: { eventId: string; onClose: () => void }) {
  const router = useRouter();
  const tz = clientTimeZone();
  const today = localFromIso(new Date().toISOString(), tz)?.date ?? new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    const res = await makeTrip({ eventId, start, end, tz });
    setBusy(false);
    if (!res.ok) return setError(res.error ?? "Couldn't make it a trip.");
    router.push(`/event/${eventId}`);
  }

  const field = "h-11 w-full rounded-xl bg-white px-3 text-[15px] text-neutral-900 outline-none";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/35" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Make it a trip"
        className="w-full max-w-md space-y-3 rounded-t-3xl bg-linen p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="text-[18px] font-bold text-neutral-900">Make it a trip</h2>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="block text-[13px] font-semibold text-neutral-600">First day</span>
            <input
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (e.target.value > end) setEnd(e.target.value);
              }}
              className={field}
            />
          </label>
          <label className="space-y-1">
            <span className="block text-[13px] font-semibold text-neutral-600">Last day</span>
            <input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} className={field} />
          </label>
        </div>
        {error && <p className="text-[13px] font-medium text-rose-600">{error}</p>}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={busy} className="h-12 rounded-2xl bg-neutral-200/70 text-[15px] font-semibold text-neutral-800">
            Cancel
          </button>
          <button
            type="button"
            onClick={go}
            disabled={busy}
            className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-fuchsia-700 text-[15px] font-bold text-white disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Make it a trip
          </button>
        </div>
      </div>
    </div>
  );
}
