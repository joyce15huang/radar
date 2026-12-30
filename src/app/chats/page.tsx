import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Lock, Megaphone, Plus, UserPlus, Users } from "lucide-react";
import { getActor } from "@/lib/actor";
import { PushToggle } from "@/components/PushToggle";
import { TabNav } from "@/components/TabNav";
import { listChats, listSoloUpcoming, type ChatRow } from "@/app/chat-list-actions";
import { inboxCount } from "@/app/inbox-actions";
import { listGroupChats, type TeamChatRow } from "@/app/team-chat-actions";
import { serverTimeZone } from "@/lib/tz";
import { initials } from "@/lib/cardTypes";

const card = "rounded-[18px] bg-white shadow-[0_8px_24px_rgba(80,50,35,0.07)]";

function when(iso: string, tz: string): string {
  const t = Date.parse(iso);
  const day = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { timeZone: tz });
  if (day(t) === day(Date.now())) return new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  if (Date.now() - t < 6 * 86_400_000) return new Date(t).toLocaleDateString("en-US", { weekday: "short", timeZone: tz });
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz });
}

const href = (r: ChatRow) => (r.postId ? `/p/${r.postId}/chat?with=${r.peerId}&from=chats` : `/chat/${r.eventId}${r.peerId ? `?with=${r.peerId}` : ""}`);

/** Chats: every plan's group chat and your private threads, plus requests waiting on you. */
export default async function ChatsPage() {
  const actor = await getActor();
  if (!actor) redirect("/login?next=/chats");
  const [all, requests, tz, groups] = await Promise.all([listChats(), inboxCount(), serverTimeZone(), listGroupChats()]);
  // Game threads live inside their group chat now.
  const rows = groups.length ? all.filter((r) => !r.teamName) : all;
  const open = rows.filter((r) => !r.closed);
  const closed = rows.filter((r) => r.closed && r.count > 0).slice(0, 20);
  const solo = open.length === 0 ? await listSoloUpcoming() : [];

  return (
    <main className="min-h-dvh bg-linen">
      <div className="mx-auto min-h-dvh max-w-xl px-4 pb-28 pt-6 sm:px-6 sm:pt-10">
        <TabNav />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h1 className="text-[30px] font-bold leading-tight tracking-tight text-neutral-900">Chats</h1>
          <Link
            href="/chats/new"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-fuchsia-700 px-4 text-[14px] font-semibold text-white transition hover:bg-fuchsia-800"
          >
            <Plus className="h-4 w-4" strokeWidth={2.6} /> New chat
          </Link>
        </div>

        {requests > 0 && (
          <Link href="/inbox" className="mb-4 flex items-center gap-3 rounded-2xl bg-fuchsia-100 px-3.5 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white">
              <UserPlus className="h-[18px] w-[18px] text-fuchsia-800" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-fuchsia-900">
                {requests} {requests === 1 ? "request" : "requests"}
              </span>
              <span className="block text-[13px] font-medium text-fuchsia-800">Friend requests and invites from new people</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-fuchsia-800" />
          </Link>
        )}

        <Groups groups={groups} tz={tz} />

        {open.length === 0 ? (
          <>
            <section className={`${card} px-5 pb-5 pt-6 text-center`}>
              <div aria-hidden className="mx-auto mb-4 w-[210px] space-y-1.5">
                <div className="mr-auto w-fit rounded-2xl rounded-bl-md bg-neutral-100 px-3 py-1.5 text-[13px] text-neutral-700">Who&rsquo;s driving?</div>
                <div className="ml-auto w-fit rounded-2xl rounded-br-md bg-fuchsia-700 px-3 py-1.5 text-[13px] text-white">I can take three</div>
              </div>
              <h2 className="text-[18px] font-bold tracking-tight text-neutral-900">Chats start with a plan</h2>
              <p className="mx-auto mt-1 max-w-[290px] text-[14px] leading-relaxed text-neutral-600">
                Invite someone and the plan gets its own chat for sorting out the details. It closes two days after.
              </p>
              <Link
                href="/plan/new"
                className="mt-4 inline-flex h-11 items-center justify-center rounded-full bg-neutral-900 px-6 text-[15px] font-bold text-white"
              >
                Make a plan
              </Link>
            </section>
            {solo.length > 0 && (
              <section className="mt-6 space-y-2">
                <h2 className="text-[13px] font-bold text-neutral-500">Or bring someone to a plan you have</h2>
                <ul className={`${card} divide-y divide-neutral-100`}>
                  {solo.map((p) => {
                    const d = new Date(p.startsAt);
                    return (
                      <li key={p.id}>
                        <Link href={`/event/${p.id}`} className="flex items-center gap-3 px-3.5 py-2.5">
                          <span className="flex h-[46px] w-[42px] shrink-0 flex-col items-center justify-center rounded-xl bg-neutral-200">
                            <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
                              {d.toLocaleDateString("en-US", { month: "short", timeZone: tz })}
                            </span>
                            <span className="text-[16px] font-bold leading-none text-neutral-900">
                              {d.toLocaleDateString("en-US", { day: "numeric", timeZone: tz })}
                            </span>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[15px] font-semibold text-neutral-900">{p.title}</span>
                            <span className="block text-[13px] text-neutral-500">
                              {d.toLocaleDateString("en-US", { weekday: "short", timeZone: tz })} · just you so far
                            </span>
                          </span>
                          <span className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-fuchsia-100 px-3.5 text-[13px] font-bold text-fuchsia-800">
                            <UserPlus className="h-3.5 w-3.5" /> Invite
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        ) : (
          <ul className={`${card} divide-y divide-neutral-100`}>
            {open.map((r) => (
              <li key={`${r.eventId}:${r.peerId ?? "group"}`}>
                <Link href={href(r)} className="flex items-center gap-3 px-3.5 py-3 transition hover:bg-neutral-50">
                  <Avatar r={r} tz={tz} />
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-[15px] ${r.unread ? "font-bold" : "font-semibold"} text-neutral-900`}>
                      {r.peerId ? r.peerName : r.planTitle}
                      {(r.peerId || r.teamName) && (
                        <span className="font-medium text-neutral-500"> · {r.peerId ? r.planTitle : r.teamName}</span>
                      )}
                    </span>
                    <span
                      className={`flex items-center gap-1.5 truncate text-[13px] ${
                        r.last?.announcement ? "font-semibold text-fuchsia-800" : r.unread ? "text-neutral-700" : "text-neutral-500"
                      }`}
                    >
                      {r.last?.announcement && <Megaphone className="h-3.5 w-3.5 shrink-0" />}
                      <span className="truncate">
                        {r.last ? `${r.peerId && r.last.author !== "You" ? "" : `${r.last.author}: `}${r.last.body}` : "No messages yet"}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    {r.last && <span className="text-[12px] font-medium text-neutral-500">{when(r.last.at, tz)}</span>}
                    {r.unread > 0 && (
                      <span
                        aria-label={`${r.unread} unread`}
                        className="flex h-5 min-w-5 items-center justify-center rounded-full bg-fuchsia-700 px-1.5 text-[11px] font-bold text-white"
                      >
                        {r.unread > 99 ? "99+" : r.unread}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {closed.length > 0 && (
          <section className="mt-6 space-y-2">
            <h2 className="text-[12px] font-bold uppercase tracking-wide text-neutral-500">Closed · kept with the plan</h2>
            <ul className="space-y-2">
              {closed.map((r) => (
                <li key={`${r.eventId}:${r.peerId ?? "group"}`}>
                  <Link href={href(r)} className="flex items-center gap-3 rounded-2xl bg-white px-3.5 py-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-100">
                      <Lock className="h-[15px] w-[15px] text-neutral-500" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-neutral-600">
                        {r.peerId ? `${r.peerName} · ${r.planTitle}` : r.planTitle}
                      </span>
                      <span className="block text-[13px] text-neutral-500">
                        {r.startsAt ? `${new Date(r.startsAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: tz })} · ` : ""}
                        {r.count} {r.count === 1 ? "message" : "messages"}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="mt-6">
          <PushToggle />
        </div>
      </div>
    </main>
  );
}

function Groups({ groups, tz }: { groups: TeamChatRow[]; tz: string }) {
  return (
    <section className="mb-6 space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-[12px] font-bold uppercase tracking-wide text-neutral-500">Groups</h2>
        <Link href="/teams/new" className="text-[13px] font-semibold text-fuchsia-800 hover:underline">
          New group
        </Link>
      </div>
      {groups.length === 0 ? (
        <Link href="/teams/new" className={`${card} flex items-center gap-3 px-3.5 py-3 transition hover:bg-neutral-50`}>
          <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[14px] bg-neutral-100">
            <Users className="h-5 w-5 text-neutral-600" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-neutral-900">Start a group</span>
            <span className="block text-[13px] text-neutral-500">A team, a club, a standing crew — chat, schedule, who&rsquo;s in</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400" />
        </Link>
      ) : (
        <ul className={`${card} divide-y divide-neutral-100`}>
          {groups.map((g) => (
            <li key={g.teamId}>
              <Link href={`/team/${g.teamId}/chat`} className="flex items-center gap-3 px-3.5 py-3 transition hover:bg-neutral-50">
                <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[14px] bg-neutral-900 text-[13px] font-bold text-white">
                  {initials(g.name)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-[15px] ${g.unread ? "font-bold" : "font-semibold"} text-neutral-900`}>
                    {g.name}
                    <span className="font-medium text-neutral-500"> · {g.members}</span>
                  </span>
                  <span className={`block truncate text-[13px] ${g.unread ? "text-neutral-700" : "text-neutral-500"}`}>
                    {g.last
                      ? `${g.last.author ? `${g.last.author}: ` : ""}${g.last.body}`
                      : g.next
                        ? `Next: ${g.next.title} · ${new Date(g.next.startsAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz })}`
                        : "No messages yet"}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  {g.last && <span className="text-[12px] font-medium text-neutral-500">{when(g.last.at, tz)}</span>}
                  {g.unread > 0 && (
                    <span
                      aria-label={`${g.unread} unread`}
                      className="flex h-5 min-w-5 items-center justify-center rounded-full bg-fuchsia-700 px-1.5 text-[11px] font-bold text-white"
                    >
                      {g.unread > 99 ? "99+" : g.unread}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Avatar({ r, tz }: { r: ChatRow; tz: string }) {
  if (r.peerId) {
    return (
      <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-violet-600 text-[15px] font-bold text-white">
        {initials(r.peerName ?? "?")}
      </span>
    );
  }
  if (r.teamName) {
    return (
      <span className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[14px] bg-neutral-900 text-[13px] font-bold text-white">
        {initials(r.teamName)}
      </span>
    );
  }
  const d = r.startsAt ? new Date(r.startsAt) : null;
  return (
    <span className="flex h-[46px] w-[46px] shrink-0 flex-col items-center justify-center rounded-[14px] bg-neutral-200">
      <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-600">
        {d ? d.toLocaleDateString("en-US", { month: "short", timeZone: tz }) : ""}
      </span>
      <span className="text-[17px] font-bold leading-none text-neutral-900">
        {d ? d.toLocaleDateString("en-US", { day: "numeric", timeZone: tz }) : "·"}
      </span>
    </span>
  );
}
