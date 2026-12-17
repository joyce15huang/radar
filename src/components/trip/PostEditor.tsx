"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bold, Heading2, ImagePlus, Italic, Link2, List, Loader2, Quote } from "lucide-react";
import { uploadChatPhoto } from "@/lib/chatImage";
import { publicImageUrl } from "@/lib/storage";
import { dayRange, httpUrl, type Block, type PostDoc, type Run } from "@/lib/trip";
import { ScheduleStrip, type StripData } from "./ScheduleStrip";
import { savePost } from "@/app/trip-actions";
import { PROSE } from "./prose";

// ---------- blocks <-> editor DOM ----------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function runsHtml(runs: Run[]): string {
  return runs
    .map((r) => {
      let h = esc(r.text).replace(/\n/g, "<br>");
      if (r.i) h = `<i>${h}</i>`;
      if (r.b) h = `<b>${h}</b>`;
      if (r.href) h = `<a href="${esc(r.href)}">${h}</a>`;
      return h;
    })
    .join("");
}
function figureHtml(path: string, caption: string): string {
  const url = publicImageUrl(path) ?? "";
  return `<figure contenteditable="false" data-path="${esc(path)}"><img src="${esc(url)}" alt=""><figcaption contenteditable="true">${esc(caption)}</figcaption></figure>`;
}
function toHtml(blocks: Block[]): string {
  if (!blocks.length) return "<p><br></p>";
  return blocks
    .map((b) => {
      if (b.t === "h") return `<h2>${runsHtml(b.runs)}</h2>`;
      if (b.t === "quote") return `<blockquote>${runsHtml(b.runs)}</blockquote>`;
      if (b.t === "ul") return `<ul>${b.items.map((it) => `<li>${runsHtml(it)}</li>`).join("")}</ul>`;
      if (b.t === "img") return figureHtml(b.path, b.caption);
      return `<p>${runsHtml(b.runs)}</p>`;
    })
    .join("");
}

type Fmt = { b?: boolean; i?: boolean; href?: string };
function collectRuns(node: Node, f: Fmt, out: Run[]) {
  const push = (text: string) => {
    if (!text) return;
    const r: Run = { text };
    if (f.b) r.b = true;
    if (f.i) r.i = true;
    if (f.href) r.href = f.href;
    out.push(r);
  };
  if (node.nodeType === Node.TEXT_NODE) return push((node.textContent ?? "").replace(/ /g, " "));
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  if (el.tagName === "BR") return push("\n");
  if (el.tagName === "FIGURE") return;
  const fw = el.style.fontWeight;
  const nf: Fmt = {
    b: f.b || el.tagName === "B" || el.tagName === "STRONG" || fw === "bold" || Number(fw) >= 600,
    i: f.i || el.tagName === "I" || el.tagName === "EM" || el.style.fontStyle === "italic",
    href: el.tagName === "A" ? (httpUrl(el.getAttribute("href")) ?? undefined) : f.href,
  };
  el.childNodes.forEach((c) => collectRuns(c, nf, out));
}
function runsOf(el: Node): Run[] {
  const out: Run[] = [];
  el.childNodes.forEach((c) => collectRuns(c, {}, out));
  // drop trailing line breaks
  while (out.length && /^\n*$/.test(out[out.length - 1].text)) out.pop();
  if (out.length) out[out.length - 1].text = out[out.length - 1].text.replace(/\n+$/, "");
  return out;
}
const BLOCK_TAGS = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "BLOCKQUOTE", "UL", "OL", "FIGURE"]);
function toBlocks(root: Node): Block[] {
  const out: Block[] = [];
  let inline: Node[] = [];
  const flush = () => {
    if (!inline.length) return;
    const holder = document.createElement("p");
    inline.forEach((n) => holder.appendChild(n.cloneNode(true)));
    const runs = runsOf(holder);
    if (runs.some((r) => r.text.trim())) out.push({ t: "p", runs });
    inline = [];
  };
  root.childNodes.forEach((n) => {
    const el = n as HTMLElement;
    // The schedule boxes under "Day N" headings are display only: never saved.
    if (n.nodeType === Node.ELEMENT_NODE && el.dataset.strip !== undefined) return;
    if (n.nodeType !== Node.ELEMENT_NODE || !BLOCK_TAGS.has(el.tagName)) {
      inline.push(n);
      return;
    }
    flush();
    const tag = el.tagName;
    if (tag === "FIGURE") {
      const path = el.dataset.path;
      if (path) out.push({ t: "img", path, caption: (el.querySelector("figcaption")?.textContent ?? "").trim() });
    } else if (tag[0] === "H") {
      out.push({ t: "h", runs: runsOf(el) });
    } else if (tag === "BLOCKQUOTE") {
      out.push({ t: "quote", runs: runsOf(el) });
    } else if (tag === "UL" || tag === "OL") {
      const items = [...el.children].filter((c) => c.tagName === "LI").map((li) => runsOf(li));
      out.push({ t: "ul", items });
    } else if ([...el.children].some((c) => BLOCK_TAGS.has(c.tagName))) {
      out.push(...toBlocks(el));
    } else {
      out.push({ t: "p", runs: runsOf(el) });
    }
  });
  flush();
  return out.filter((b) => (b.t === "img" ? true : b.t === "ul" ? b.items.length > 0 : b.runs.some((r) => r.text.trim())));
}

/** Keep the toolbar above the on-screen keyboard. */
function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const on = () => setInset(Math.max(0, window.innerHeight - vv.height - vv.offsetTop));
    vv.addEventListener("resize", on);
    vv.addEventListener("scroll", on);
    return () => {
      vv.removeEventListener("resize", on);
      vv.removeEventListener("scroll", on);
    };
  }, []);
  return inset;
}

interface Anchor {
  el: HTMLElement;
  from: number;
  to: number;
}

/**
 * Put a read-only schedule box right after every "Day N" heading, and take away
 * boxes whose heading is gone or changed. Only touches the DOM when something changed,
 * so the caret isn't disturbed while typing.
 */
function syncStrips(root: HTMLElement, days: number): Anchor[] | null {
  let changed = false;
  const anchors: Anchor[] = [];
  const kids = [...root.children] as HTMLElement[];
  for (const el of kids) {
    if (el.dataset.strip === undefined) continue;
    const prev = el.previousElementSibling as HTMLElement | null;
    const range = prev && /^H[1-4]$/.test(prev.tagName) ? dayRange(prev.textContent ?? "", days) : null;
    if (!range) {
      el.remove();
      changed = true;
    }
  }
  for (const h of [...root.children] as HTMLElement[]) {
    if (!/^H[1-4]$/.test(h.tagName)) continue;
    const range = dayRange(h.textContent ?? "", days);
    if (!range) continue;
    let box = h.nextElementSibling as HTMLElement | null;
    if (!box || box.dataset.strip === undefined) {
      box = document.createElement("div");
      box.dataset.strip = "";
      box.contentEditable = "false";
      box.setAttribute("aria-hidden", "false");
      h.after(box);
      changed = true;
    }
    if (box.dataset.range !== `${range[0]}-${range[1]}`) {
      box.dataset.range = `${range[0]}-${range[1]}`;
      changed = true;
    }
    anchors.push({ el: box, from: range[0], to: range[1] });
  }
  return changed ? anchors : null;
}

export function PostEditor({
  eventId,
  tripTitle,
  initial,
  strip,
}: {
  eventId: string;
  tripTitle: string;
  initial: PostDoc;
  /** The trip's schedule: "Day N" headings show it right in the editor. */
  strip?: StripData;
}) {
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState(initial.title);
  const [state, setState] = useState<"idle" | "dirty" | "saving" | "saved" | "error">("idle");
  const [uploading, setUploading] = useState(false);
  const [active, setActive] = useState({ b: false, i: false, h: false, q: false, ul: false });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inset = useKeyboardInset();
  const titleRef = useRef(title);
  titleRef.current = title;
  const [anchors, setAnchors] = useState<Anchor[]>([]);
  const stripTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshStrips = useCallback(() => {
    if (!strip || !ref.current) return;
    const next = syncStrips(ref.current, strip.sched.length);
    if (next) setAnchors(next);
  }, [strip]);
  const refreshSoon = useCallback(() => {
    if (stripTimer.current) clearTimeout(stripTimer.current);
    stripTimer.current = setTimeout(refreshStrips, 350);
  }, [refreshStrips]);

  useEffect(() => {
    if (ref.current) ref.current.innerHTML = toHtml(initial.blocks);
    refreshStrips();
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = useCallback(async () => {
    if (!ref.current) return true;
    if (timer.current) clearTimeout(timer.current);
    setState("saving");
    const res = await savePost(eventId, { title: titleRef.current, blocks: toBlocks(ref.current) });
    setState(res.ok ? "saved" : "error");
    return res.ok;
  }, [eventId]);

  const touch = useCallback(() => {
    setState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, 1500);
  }, [save]);

  useEffect(() => {
    const on = () => {
      const blk = String(document.queryCommandValue("formatBlock") || "").toLowerCase();
      setActive({
        b: document.queryCommandState("bold"),
        i: document.queryCommandState("italic"),
        ul: document.queryCommandState("insertUnorderedList"),
        h: blk.startsWith("h"),
        q: blk === "blockquote",
      });
    };
    document.addEventListener("selectionchange", on);
    return () => document.removeEventListener("selectionchange", on);
  }, []);

  const cmd = (name: string, value?: string) => {
    ref.current?.focus();
    document.execCommand(name, false, value);
    touch();
    refreshSoon();
  };
  const block = (tag: "h2" | "blockquote") => {
    const cur = String(document.queryCommandValue("formatBlock") || "").toLowerCase();
    cmd("formatBlock", cur === tag ? "<p>" : `<${tag}>`);
  };
  function link() {
    const raw = window.prompt("Link");
    if (raw === null) return;
    const url = httpUrl(raw.trim()) ?? httpUrl(`https://${raw.trim()}`);
    if (url) cmd("createLink", url);
  }
  async function addPhoto(file: File) {
    const root = ref.current;
    if (!root) return;
    // Remember where the caret was: the photo goes after that paragraph.
    const sel = window.getSelection();
    let at: Node | null = sel?.anchorNode ?? null;
    while (at && at.parentNode !== root) at = at.parentNode;
    setUploading(true);
    try {
      const path = await uploadChatPhoto(file);
      const tpl = document.createElement("template");
      tpl.innerHTML = figureHtml(path, "") + "<p><br></p>";
      const after = tpl.content.lastChild as HTMLElement;
      if (at && at.parentNode === root) root.insertBefore(tpl.content, at.nextSibling);
      else root.appendChild(tpl.content);
      const r = document.createRange();
      r.setStart(after, 0);
      r.collapse(true);
      sel?.removeAllRanges();
      sel?.addRange(r);
      touch();
      refreshSoon();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "Couldn't add that photo.");
    } finally {
      setUploading(false);
    }
  }

  const btn = (on: boolean) =>
    `flex h-9 min-w-9 items-center justify-center rounded-lg px-1.5 ${on ? "bg-neutral-900 text-white" : "text-neutral-900"}`;
  const keep = (e: React.MouseEvent) => e.preventDefault(); // don't steal the selection

  return (
    <main className="min-h-dvh bg-[#FFFCF8]">
      <div className="mx-auto max-w-xl px-4 pb-40 pt-3 sm:px-6">
        <div className="flex h-12 items-center justify-between">
          <Link href={`/event/${eventId}`} className="text-[15px] text-neutral-500">
            ‹ {tripTitle}
          </Link>
          <span className="text-[13px] text-neutral-400">
            {state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "error" ? "Not saved" : state === "dirty" ? "Editing" : ""}
          </span>
          <button
            type="button"
            onClick={async () => {
              if (await save()) router.push(`/event/${eventId}/itinerary`);
            }}
            className="text-[15px] font-bold text-fuchsia-800"
          >
            Done
          </button>
        </div>

        <textarea
          value={title}
          onChange={(e) => {
            setTitle(e.target.value.replace(/\n/g, " "));
            touch();
          }}
          rows={1}
          maxLength={120}
          aria-label="Title"
          className="mt-3 w-full resize-none bg-transparent text-[28px] font-bold leading-tight tracking-tight text-neutral-900 outline-none [field-sizing:content]"
        />

        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline
          aria-label="Itinerary"
          onInput={() => {
            touch();
            refreshSoon();
          }}
          onPaste={(e) => {
            // Paste as plain text: keeps the post clean and safe.
            e.preventDefault();
            document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
          }}
          className={`${PROSE} mt-2 min-h-[50vh] outline-none [&>*:first-child]:mt-0`}
        />
      </div>

      {strip && anchors.map((a) => createPortal(<ScheduleStrip data={strip} from={a.from} to={a.to} />, a.el, a.el.dataset.range + String(anchors.indexOf(a))))}
      <div
        className="fixed inset-x-0 z-40 border-t border-neutral-200 bg-[#FFFCF8]/95 backdrop-blur"
        style={{ bottom: inset }}
      >
        <div className="mx-auto flex max-w-xl items-center gap-1 px-3 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))]">
          <button type="button" aria-label="Bold" onMouseDown={keep} onClick={() => cmd("bold")} className={btn(active.b)}>
            <Bold className="h-[18px] w-[18px]" strokeWidth={2.4} />
          </button>
          <button type="button" aria-label="Italic" onMouseDown={keep} onClick={() => cmd("italic")} className={btn(active.i)}>
            <Italic className="h-[18px] w-[18px]" />
          </button>
          <button type="button" aria-label="Heading" onMouseDown={keep} onClick={() => block("h2")} className={btn(active.h)}>
            <Heading2 className="h-[18px] w-[18px]" />
          </button>
          <button type="button" aria-label="List" onMouseDown={keep} onClick={() => cmd("insertUnorderedList")} className={btn(active.ul)}>
            <List className="h-[18px] w-[18px]" />
          </button>
          <button type="button" aria-label="Quote" onMouseDown={keep} onClick={() => block("blockquote")} className={btn(active.q)}>
            <Quote className="h-[18px] w-[18px]" />
          </button>
          <span className="mx-1 h-5 w-px bg-neutral-200" />
          <button type="button" aria-label="Add a photo" onMouseDown={keep} onClick={() => fileRef.current?.click()} className={btn(false)}>
            {uploading ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <ImagePlus className="h-[18px] w-[18px]" />}
          </button>
          <button type="button" aria-label="Link" onMouseDown={keep} onClick={link} className={btn(false)}>
            <Link2 className="h-[18px] w-[18px]" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) addPhoto(f);
            }}
          />
        </div>
      </div>
    </main>
  );
}
