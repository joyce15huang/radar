"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2 } from "lucide-react";
import { setMaybe, updateCardStatus } from "@/app/feed-actions";
import type { OpenAsk } from "@/lib/openAsks";

/** Plans still gathering answers, pinned above the calendar. Answer in one tap. */
export function OpenAsks({ asks }: { asks: OpenAsk[] }) {
  if (!asks.length) return null;
  return (
    <section aria-label="Open asks" className="mb-5 space-y-2">
      <h2 className="px-0.5 text-[12px] font-extrabold tracking-[0.06em] text-fuchsia-800">WAITING ON ANSWERS</h2>
      {asks.map((a) => (
        <AskCard key={a.eventId} a={a} />
      ))}
    </section>
  );
}

function AskCard({ a }: { a: OpenAsk }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"in" | "maybe" | null>(null);
  const [answered, setAnswered] = useState<"in" | "maybe" | null>(null);

  async function answer(kind: "in" | "maybe") {
    setBusy(kind);
    let ok = true;
    if (kind === "in") {
      const res = await updateCardStatus(a.cardId, "accepted");
      ok = res?.state !== "full";
    } else ok = (await setMaybe(a.cardId)).ok;
    setBusy(null);
    if (ok) setAnswered(kind);
    router.refresh();
  }

  return (
    <div className="rounded-[18px] bg-white px-4 py-3 shadow-[0_8px_24px_rgba(80,50,35,0.07)]">
      <Link href={`/event/${a.eventId}`} className="flex items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-bold text-neutral-900">{a.title}</span>
          <span className="block truncate text-[13px] text-neutral-500">{a.line}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-neutral-300" />
      </Link>
      {a.progress && (
        <div className="mt-2 flex gap-1" aria-hidden>
          {Array.from({ length: Math.min(a.progress.goal, 24) }, (_, i) => (
            <span key={i} className={`h-1.5 flex-1 rounded-full ${i < a.progress!.in ? "bg-fuchsia-700" : "bg-neutral-200"}`} />
          ))}
        </div>
      )}
      {a.unanswered && !answered && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!!busy}
            onClick={() => answer("in")}
            className="flex h-10 items-center justify-center rounded-xl bg-fuchsia-700 text-[14px] font-bold text-white disabled:opacity-60"
          >
            {busy === "in" ? <Loader2 className="h-4 w-4 animate-spin" /> : "I'm in"}
          </button>
          <button
            type="button"
            disabled={!!busy}
            onClick={() => answer("maybe")}
            className="flex h-10 items-center justify-center rounded-xl bg-neutral-100 text-[14px] font-bold text-neutral-900 disabled:opacity-60"
          >
            {busy === "maybe" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Maybe"}
          </button>
        </div>
      )}
      {answered && <p className="mt-2 text-[13px] font-semibold text-fuchsia-800">{answered === "in" ? "You're in" : "Marked maybe"}</p>}
    </div>
  );
}
