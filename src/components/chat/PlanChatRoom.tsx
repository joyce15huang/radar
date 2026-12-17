"use client";

import { useCallback, useState } from "react";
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
                  planLabel={draft ? "Make it a plan" : "Update the plan's time"}
                />
              ),
            }))
      }
      onStartVote={peer || view?.closed ? undefined : () => setStartingVote(true)}
      overlay={
        startingVote ? (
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
