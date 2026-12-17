"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Clock, Plus, Route } from "lucide-react";

/** Round "+" on the Calendar. Tap: it rolls up into the kinds of plan (Event, Itinerary), like a speed dial. */
export function EventFormFab() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const items = [
    { href: "/plan/new?kind=find", label: "Find a time", Icon: Clock },
    { href: "/plan/new?kind=itinerary", label: "Itinerary", Icon: Route },
    { href: "/plan/new?kind=day", label: "Event", Icon: CalendarDays },
  ];

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-[#2E211D]/45" onClick={() => setOpen(false)} aria-hidden />}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50">
        <div className="mx-auto flex max-w-xl flex-col items-end gap-3 px-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6">
          {open &&
            items.map(({ href, label, Icon }, i) => (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                style={{ animationDelay: `${(items.length - 1 - i) * 40}ms` }}
                className="pointer-events-auto flex h-14 animate-[fabUp_160ms_ease-out_both] items-center gap-3 rounded-full bg-[#FFFCF8] pl-5 pr-6 text-[17px] font-semibold text-neutral-900 shadow-[0_8px_22px_rgba(46,33,29,0.22)] motion-reduce:animate-none"
              >
                <Icon className="h-5 w-5 text-fuchsia-800" strokeWidth={2} />
                {label}
              </Link>
            ))}
          <button
            type="button"
            aria-label={open ? "Close" : "New plan"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className={`pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full text-white shadow-[0_10px_24px_rgba(181,82,74,0.3)] transition active:scale-95 ${
              open ? "bg-neutral-900" : "bg-fuchsia-700 hover:bg-fuchsia-800"
            }`}
          >
            <Plus className={`h-6 w-6 transition-transform duration-200 ${open ? "rotate-45" : ""}`} strokeWidth={2.5} />
          </button>
        </div>
      </div>
      <style>{`@keyframes fabUp{from{opacity:0;transform:translateY(12px) scale(.96)}to{opacity:1;transform:none}}`}</style>
    </>
  );
}
