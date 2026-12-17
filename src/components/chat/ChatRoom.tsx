"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUp, ChartColumnBig, ChevronLeft, ImagePlus, Loader2, Lock, Megaphone, X } from "lucide-react";
import { uploadChatPhoto } from "@/lib/chatImage";
import { initials } from "@/lib/cardTypes";

export interface RoomMessage {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  imageUrl?: string | null;
  createdAt: string;
  isMine: boolean;
}

export interface RoomProps {
  backHref: string;
  title: string;
  subtitle?: string;
  /** Faces in the header (first two). */
  faces?: { id: string; name: string }[];
  /** The "Plan" / "Post" button at the right of the header. */
  link?: { href: string; label: string };
  pinned?: { author: string; body: string } | null;
  messages: RoomMessage[];
  /** Show names above other people's runs (group chats). */
  showNames?: boolean;
  /** "Read by 4" / "Read" under your last message. */
  readLabel?: string | null;
  /** A quiet line at the end ("Chat closes Sun 9 PM"). */
  systemLine?: string | null;
  closed?: boolean;
  empty?: string;
  placeholder?: string;
  canAnnounce?: boolean;
  onSend: (body: string, imagePath: string | null, announce: boolean) => Promise<string | null>;
  onDelete?: (id: string) => Promise<void>;
  /** Cards woven into the conversation by time (votes). */
  extras?: { key: string; createdAt: string; node: ReactNode }[];
  /** Shows a Start a vote button by the composer. */
  onStartVote?: () => void;
  /** A sheet over the room (the new-vote form). */
  overlay?: ReactNode;
}

const TONES = ["bg-[#2F7D6D]", "bg-[#7C5CFF]", "bg-[#B07A4F]", "bg-[#D97706]", "bg-[#3B82F6]", "bg-fuchsia-700"];
function tone(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}
function Face({ id, name, size = 28 }: { id: string; name: string; size?: number }) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full font-bold text-white ${tone(id)}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden
    >
      {initials(name.replace(/^@/, ""))}
    </span>
  );
}

function stamp(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return `Today ${time}`;
  if (now.getTime() - d.getTime() < 6 * 86_400_000) return `${d.toLocaleDateString("en-US", { weekday: "long" })} ${time}`;
  return `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

const RUN_MS = 5 * 60_000;
const GAP_MS = 30 * 60_000;

/** A full-screen chat: header, messages filling the screen, composer pinned to the bottom. */
export function ChatRoom(p: RoomProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const [picked, setPicked] = useState<string | null>(null);

  // Start at the newest message; follow new ones while you're at the bottom.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight;
  }, [p.messages.length, p.extras?.length]);

  const items: ReactNode[] = [];
  // Extras (vote cards) go in by time, between messages.
  const extras = [...(p.extras ?? [])].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  let ex = 0;
  const flushExtras = (before: number) => {
    while (ex < extras.length && Date.parse(extras[ex].createdAt) <= before) {
      items.push(
        <li key={`x-${extras[ex].key}`} className="my-2.5">
          {extras[ex].node}
        </li>,
      );
      ex++;
    }
  };
  p.messages.forEach((m, i) => {
    flushExtras(Date.parse(m.createdAt));
    const prev = p.messages[i - 1];
    const next = p.messages[i + 1];
    const t = Date.parse(m.createdAt);
    const gap = !prev || t - Date.parse(prev.createdAt) > GAP_MS;
    const startsRun = gap || prev.authorId !== m.authorId || t - Date.parse(prev.createdAt) > RUN_MS;
    const endsRun =
      !next || next.authorId !== m.authorId || Date.parse(next.createdAt) - t > RUN_MS || Date.parse(next.createdAt) - t > GAP_MS;
    if (gap) {
      items.push(
        <li key={`t-${m.id}`} className="py-2 text-center text-[12px] font-medium text-neutral-500">
          {stamp(m.createdAt)}
        </li>,
      );
    }
    const mineShape = `${startsRun ? "rounded-tr-[20px]" : "rounded-tr-[6px]"} ${endsRun ? "rounded-br-[6px]" : "rounded-br-[6px]"} rounded-l-[20px]`;
    const theirShape = `${startsRun ? "rounded-tl-[20px]" : "rounded-tl-[6px]"} rounded-bl-[6px] rounded-r-[20px]`;
    items.push(
      <li key={m.id} className={startsRun ? "mt-2" : "mt-0.5"}>
        {p.showNames && !m.isMine && startsRun && (
          <p className="mb-0.5 ml-10 text-[12px] font-medium text-neutral-500">{m.authorName}</p>
        )}
        <div className={`flex items-end gap-2 ${m.isMine ? "justify-end" : ""}`}>
          {!m.isMine && (endsRun ? <Face id={m.authorId} name={m.authorName} /> : <span className="w-7 shrink-0" />)}
          <div className={`flex max-w-[76%] flex-col gap-1 ${m.isMine ? "items-end" : "items-start"}`}>
            {m.imageUrl && (
              <a href={m.imageUrl} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-[18px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.imageUrl} alt="" loading="lazy" className="max-h-[320px] w-auto max-w-full object-cover" />
              </a>
            )}
            {m.body && (
              <button
                type="button"
                onClick={() => m.isMine && p.onDelete && setPicked((v) => (v === m.id ? null : m.id))}
                className={`whitespace-pre-wrap break-words px-3.5 py-2 text-left text-[16px] leading-[1.35] ${
                  m.isMine ? `${mineShape} bg-fuchsia-700 text-white` : `${theirShape} bg-white text-neutral-900`
                } ${m.isMine && p.onDelete ? "cursor-pointer" : "cursor-default"}`}
              >
                {m.body}
              </button>
            )}
            {picked === m.id && p.onDelete && (
              <button
                type="button"
                onClick={async () => {
                  setPicked(null);
                  await p.onDelete!(m.id);
                }}
                className="text-[12px] font-semibold text-rose-700"
              >
                Delete message
              </button>
            )}
          </div>
        </div>
      </li>,
    );
  });

  flushExtras(Infinity);

  const lastMine = [...p.messages].reverse().find((m) => m.isMine);
  const lastIsMine = p.messages.length > 0 && p.messages[p.messages.length - 1].isMine;

  return (
    <div className="flex h-dvh flex-col bg-linen">
      <header className="flex shrink-0 items-center gap-2.5 border-b border-neutral-200 bg-linen/95 px-2 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))] backdrop-blur">
        <Link href={p.backHref} aria-label="Back" className="flex h-10 w-9 shrink-0 items-center justify-center text-neutral-900">
          <ChevronLeft className="h-7 w-7" strokeWidth={2.2} />
        </Link>
        {p.faces && p.faces.length > 0 && (
          <span className="flex shrink-0">
            {p.faces.slice(0, 2).map((f, i) => (
              <span key={f.id} className={`${i ? "-ml-2.5 rounded-full ring-2 ring-linen" : ""}`}>
                <Face id={f.id} name={f.name} size={32} />
              </span>
            ))}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-bold text-neutral-900">{p.title}</span>
          {p.subtitle && <span className="block truncate text-[12px] text-neutral-500">{p.subtitle}</span>}
        </span>
        {p.link && (
          <Link
            href={p.link.href}
            className="mr-1 shrink-0 rounded-full border border-neutral-300 px-3 py-1.5 text-[13px] font-bold text-neutral-900"
          >
            {p.link.label}
          </Link>
        )}
      </header>

      {p.pinned && (
        <div className="flex shrink-0 items-center gap-2 bg-fuchsia-100 px-4 py-2 text-[13px] text-neutral-900">
          <Megaphone className="h-3.5 w-3.5 shrink-0 text-fuchsia-800" />
          <span className="truncate">
            <b className="text-fuchsia-800">{p.pinned.author}:</b> {p.pinned.body}
          </span>
        </div>
      )}

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
        className="flex flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-3"
      >
        <ul className="mt-auto pt-3">
          {p.messages.length === 0 && !extras.length && p.empty && <li className="py-10 text-center text-[14px] text-neutral-500">{p.empty}</li>}
          {items}
          {lastIsMine && lastMine && p.readLabel && (
            <li className="mt-1 pr-1 text-right text-[11px] font-medium text-neutral-500">{p.readLabel}</li>
          )}
          {p.systemLine && <li className="pt-3 text-center text-[12px] text-neutral-500">{p.systemLine}</li>}
        </ul>
      </div>

      {p.closed ? (
        <div className="flex shrink-0 items-center justify-center gap-1.5 border-t border-neutral-200 px-4 pb-[calc(0.9rem+env(safe-area-inset-bottom))] pt-3 text-[13px] text-neutral-500">
          <Lock className="h-3.5 w-3.5" /> This chat has closed.
        </div>
      ) : (
        <Composer {...p} onSent={() => (nearBottom.current = true)} />
      )}
      {p.overlay}
    </div>
  );
}

function Composer({
  placeholder = "Message",
  canAnnounce,
  onSend,
  onSent,
  onStartVote,
}: RoomProps & { onSent: () => void }) {
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [announce, setAnnounce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function send() {
    if (busy || (!body.trim() && !file)) return;
    setBusy(true);
    setError(null);
    try {
      const path = file && !announce ? await uploadChatPhoto(file) : null;
      const err = await onSend(body, path, announce);
      if (err) return setError(err);
      setBody("");
      setFile(null);
      setAnnounce(false);
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shrink-0 border-t border-neutral-200 bg-linen px-2.5 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-2">
      {preview && (
        <div className="relative mb-2 ml-11 inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Photo to send" className="h-24 rounded-xl object-cover" />
          <button
            type="button"
            onClick={() => setFile(null)}
            aria-label="Remove photo"
            className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-neutral-900 text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && <p className="mb-1 px-2 text-[13px] font-medium text-rose-700">{error}</p>}
      <div className="flex items-end gap-2">
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setFile(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={announce}
          aria-label="Add a photo"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-200/80 text-neutral-800 disabled:opacity-40"
        >
          <ImagePlus className="h-[18px] w-[18px]" />
        </button>
        {onStartVote && (
          <button
            type="button"
            onClick={onStartVote}
            aria-label="Start a vote"
            title="Start a vote"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-200/80 text-neutral-800"
          >
            <ChartColumnBig className="h-[18px] w-[18px]" />
          </button>
        )}
        {canAnnounce && (
          <button
            type="button"
            onClick={() => setAnnounce((a) => !a)}
            aria-pressed={announce}
            aria-label="Send as an announcement"
            title="Announce: pinned, and on everyone's Today"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
              announce ? "bg-fuchsia-700 text-white" : "bg-neutral-200/80 text-neutral-800"
            }`}
          >
            <Megaphone className="h-[17px] w-[17px]" />
          </button>
        )}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !("ontouchstart" in window)) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          maxLength={2000}
          placeholder={announce ? "Announce to everyone" : placeholder}
          aria-label={placeholder}
          className="max-h-32 min-h-[38px] flex-1 resize-none rounded-[20px] border border-neutral-300 bg-white px-3.5 py-[7px] text-[16px] leading-[1.35] text-neutral-900 outline-none placeholder:text-neutral-400"
          style={{ fieldSizing: "content" } as React.CSSProperties}
        />
        <button
          type="button"
          onClick={send}
          disabled={busy || (!body.trim() && !file)}
          aria-label="Send"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fuchsia-700 text-white disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.6} />}
        </button>
      </div>
    </div>
  );
}
