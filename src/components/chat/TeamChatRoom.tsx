"use client";

import { useCallback, useState } from "react";
import { CalendarDays, Loader2, MapPin } from "lucide-react";
import { deleteTeamMessage, postTeamMessage, type TeamChatGame, type TeamChatView } from "@/app/team-chat-actions";
import { setTeamAnswer } from "@/app/team-actions";
import { readApi } from "@/lib/readApi";
import { ChatRoom } from "./ChatRoom";
import { usePoll } from "./usePoll";

/**
 * A group's own chat (Chats → Groups): talk, captains' announcements pinned on
 * top, schedule changes as quiet lines, and each coming game as a card to answer
 * In / Maybe / Out right in the conversation (about a week before it happens).
 */
export function TeamChatRoom({ teamId, title, subtitle }: { teamId: string; title: string; subtitle: string }) {
  const [view, setView] = useState<TeamChatView | null>(null);
  const load = useCallback(() => {
    readApi("getTeamChat", teamId)
      .then((v) => v && setView(v))
      .catch(() => {});
  }, [teamId]);
  usePoll(load);

  const talk = (view?.messages ?? []).filter((m) => m.kind !== "system");
  const lines = (view?.messages ?? []).filter((m) => m.kind === "system");

  return (
    <ChatRoom
      backHref="/chats"
      title={view?.name ?? title}
      subtitle={subtitle}
      link={{ href: `/team/${teamId}`, label: "Group" }}
      pinned={view?.announcement ? { author: view.announcement.isMine ? "You" : view.announcement.authorName, body: view.announcement.body } : null}
      messages={talk.map((m) => ({
        id: m.id,
        authorId: m.authorId,
        authorName: m.authorName,
        body: m.kind === "announcement" ? `📣 ${m.body}` : m.body,
        imageUrl: m.imageUrl,
        createdAt: m.createdAt,
        isMine: m.isMine,
      }))}
      showNames
      empty={view ? "Say hi to the group." : undefined}
      placeholder="Message the group"
      canAnnounce={!!view?.canAnnounce}
      extras={[
        ...lines.map((m) => ({
          key: m.id,
          createdAt: m.createdAt,
          node: <p className="px-6 text-center text-[12.5px] font-medium leading-snug text-neutral-500">{m.body}</p>,
        })),
        ...(view?.games ?? []).map((g) => ({ key: `g-${g.id}`, createdAt: g.showAt, node: <GameCard game={g} onChanged={load} /> })),
      ]}
      onSend={async (body, imagePath, announce) => {
        const res = await postTeamMessage(teamId, body, { imagePath, announce });
        if (!res.ok) return res.error ?? "Couldn't send.";
        load();
        return null;
      }}
      onDelete={async (id) => {
        await deleteTeamMessage(id);
        load();
      }}
    />
  );
}

/** One coming game in the chat: when, where, how many are in, and your answer. */
function GameCard({ game, onChanged }: { game: TeamChatGame; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [mine, setMine] = useState(game.myAnswer);
  const d = new Date(game.startsAt);
  const day = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const time = game.allDay ? "" : d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const need = game.minPlayers ? Math.max(0, game.minPlayers - game.inCount) : 0;

  async function answer(a: "in" | "maybe" | "out") {
    if (!game.cardId || busy) return;
    setBusy(a);
    setMine(a);
    await setTeamAnswer(game.cardId, a);
    setBusy(null);
    onChanged();
  }

  const btn = (a: "in" | "maybe" | "out", label: string, on: string) => (
    <button
      type="button"
      onClick={() => answer(a)}
      disabled={!game.cardId || !!busy}
      aria-pressed={mine === a}
      className={`flex h-9 items-center justify-center rounded-xl text-[14px] font-bold transition disabled:opacity-60 ${
        mine === a ? on : "bg-neutral-100 text-neutral-800 hover:bg-neutral-200"
      }`}
    >
      {busy === a ? <Loader2 className="h-4 w-4 animate-spin" /> : label}
    </button>
  );

  return (
    <div className="mx-1 rounded-[18px] bg-white p-3.5 shadow-[0_6px_18px_rgba(80,50,35,0.09)]">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-extrabold tracking-[0.06em] text-fuchsia-800">{game.kind === "practice" ? "PRACTICE" : "GAME"}</span>
        <span className="text-[12px] text-neutral-500">{[day, time].filter(Boolean).join(" · ")}</span>
      </div>
      <p className="mt-0.5 break-words text-[16px] font-bold text-neutral-900">{game.title}</p>
      {game.location && (
        <p className="mt-0.5 flex items-center gap-1 text-[13px] text-neutral-500">
          <MapPin className="h-3.5 w-3.5" /> {game.location}
        </p>
      )}
      <p className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-neutral-700">
        <CalendarDays className="h-3.5 w-3.5 text-neutral-500" />
        {game.inCount} in{game.maybeCount ? ` · ${game.maybeCount} maybe` : ""}
        {game.minPlayers ? (need > 0 ? <span className="text-fuchsia-800"> · need {need}</span> : <span className="text-emerald-700"> · enough</span>) : null}
      </p>
      {game.cardId ? (
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {btn("in", "In", "bg-fuchsia-700 text-white")}
          {btn("maybe", "Maybe", "bg-amber-100 text-amber-900")}
          {btn("out", "Out", "bg-neutral-900 text-white")}
        </div>
      ) : (
        <p className="mt-2 text-[12.5px] text-neutral-500">You&rsquo;re a sub: the captain will ask if they need you.</p>
      )}
    </div>
  );
}
