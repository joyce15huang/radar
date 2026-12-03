"use client";

import { useCallback, useState } from "react";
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
}: {
  eventId: string;
  peer: string | null;
  title: string;
  subtitle: string;
  faces: { id: string; name: string }[];
}) {
  const [view, setView] = useState<ChatView | null>(null);
  const load = useCallback(() => {
    readApi("getChat", eventId)
      .then((v) => {
        setView(v);
        if (v) void readApi("markChatRead", eventId, [peer ?? "group"]);
      })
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
