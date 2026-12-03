"use client";

import { useEffect, useRef } from "react";

/** Run `fn` now, then every `ms` while the page is visible (and again when it comes back). */
export function usePoll(fn: () => void, ms = 6000) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    ref.current();
    const tick = () => document.visibilityState === "visible" && ref.current();
    const id = setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ms]);
}
