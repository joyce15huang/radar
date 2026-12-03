"use client";

import { useCallback, useState } from "react";
import { sendPostMessage, type PostThreadView } from "@/app/open-post-actions";
import { readApi } from "@/lib/readApi";
import { ChatRoom } from "./ChatRoom";
import { usePoll } from "./usePoll";

/** A private thread about an open post — full screen, like any chat. */
export function PostChatRoom({ initial, backHref }: { initial: PostThreadView; backHref: string }) {
  const [view, setView] = useState(initial);
  const load = useCallback(() => {
    readApi("getPostThread", initial.postId, initial.mine ? initial.peerId : null)
      .then((v) => v && setView(v))
      .catch(() => {});
  }, [initial.postId, initial.peerId, initial.mine]);
  usePoll(load);

  return (
    <ChatRoom
      backHref={backHref}
      title={view.peerName}
      subtitle={[view.title, view.when].filter(Boolean).join(" · ")}
      faces={[{ id: view.peerId, name: view.peerName }]}
      link={{ href: `/p/${view.postId}`, label: "Post" }}
      messages={view.messages.map((m) => ({
        ...m,
        authorId: m.isMine ? "me" : view.peerId,
        authorName: m.isMine ? "You" : view.peerName,
      }))}
      readLabel={view.readByPeer ? "Read" : null}
      closed={view.closed}
      empty={view.mine ? `Only you and ${view.peerName} see this.` : `Ask ${view.peerName} anything. Only they see this.`}
      onSend={async (body, imagePath) => {
        const res = await sendPostMessage(view.postId, body, view.mine ? view.peerId : undefined, imagePath);
        if (!res.ok) return res.error ?? "Couldn't send.";
        load();
        return null;
      }}
    />
  );
}
