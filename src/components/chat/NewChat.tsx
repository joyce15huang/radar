"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageCircle, X } from "lucide-react";
import { listFriendOptions } from "@/app/friends-actions";
import { createDirectEvent } from "@/app/poll-actions";
import { FriendPicker } from "@/components/FriendPicker";
import type { FriendOption } from "@/lib/friends";

/** New chat: a name and who's in it. Opens the group chat right away. */
export function NewChat() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [picked, setPicked] = useState<FriendOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    listFriendOptions()
      .then((f) => live && setFriends(f))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  async function start() {
    if (busy) return;
    if (!picked.length) return setError("Pick who's in the chat.");
    setBusy(true);
    setError(null);
    const name =
      title.trim() ||
      picked
        .slice(0, 3)
        .map((f) => f.username)
        .join(", ");
    const res = await createDirectEvent({
      title: name,
      eventTime: "Group chat",
      startsAt: null,
      hasTime: false,
      endsAt: null,
      recipientIds: picked.map((f) => f.id),
      chatOnly: true,
    });
    if (!res.ok || !res.eventId) {
      setBusy(false);
      return setError(res.error ?? "Couldn't start the chat.");
    }
    router.push(`/chat/${res.eventId}`);
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <div className="grid h-[60px] shrink-0 grid-cols-[44px_1fr_44px] items-center">
        <Link href="/chats" aria-label="Close" className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-neutral-200/60">
          <X className="h-5 w-5 text-neutral-900" />
        </Link>
        <span className="text-center text-sm font-semibold text-neutral-500">New chat</span>
        <span />
      </div>

      <div className="flex flex-1 flex-col gap-6 pt-2">
        <label className="block">
          <span className="text-[13px] font-medium text-neutral-500">Name</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="Chat name"
            className="mt-1 w-full bg-transparent text-[26px] font-bold leading-tight tracking-tight text-neutral-900 outline-none placeholder:text-neutral-300"
          />
        </label>
        <div>
          <span className="mb-2 block text-[13px] font-medium text-neutral-500">Who</span>
          <FriendPicker friends={friends} selected={picked} onChange={setPicked} />
        </div>
      </div>

      <div className="sticky bottom-0 bg-linen pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3">
        {error && <p className="mb-2 text-center text-[13px] font-medium text-rose-600">{error}</p>}
        <button
          type="button"
          onClick={start}
          disabled={busy || !picked.length}
          className="flex h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-fuchsia-700 text-[16px] font-bold text-white transition hover:bg-fuchsia-800 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MessageCircle className="h-4 w-4" />}
          {picked.length ? `Start chat with ${picked.length === 1 ? `@${picked[0].username}` : `${picked.length} friends`}` : "Start chat"}
        </button>
      </div>
    </div>
  );
}
