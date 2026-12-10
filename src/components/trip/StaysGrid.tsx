"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BedDouble, ImagePlus, Loader2, MoreHorizontal, Paperclip, Trash2, X } from "lucide-react";
import { uploadChatPhoto } from "@/lib/chatImage";
import { publicImageUrl } from "@/lib/storage";
import { readApi } from "@/lib/readApi";
import { addDays } from "@/lib/itinerary";
import { httpUrl, type Stay } from "@/lib/trip";
import { removeTripItem, restoreStays, setStay } from "@/app/trip-actions";
import { CARD, SectionTitle } from "./bits";

const ROW = 64;
const fmt = (ymd: string, o: Intl.DateTimeFormatOptions) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(new Date(Date.UTC(y, m - 1, d, 12)));
};

const fieldsOf = (s: Stay) => ({
  id: s.id,
  name: s.name,
  url: s.url,
  image: s.image,
  site: s.site,
  from: s.from,
  nights: s.nights,
  links: s.links,
  photos: s.photos,
  note: s.note,
});

/** One row per night. Fill a night (type a name or paste a link), then drag its bottom edge to cover more nights. */
export function StaysGrid({ eventId, start, days, stays }: { eventId: string; start: string; days: number; stays: Stay[] }) {
  const router = useRouter();
  const nights = Math.max(0, days - 1);
  const [editing, setEditing] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [undo, setUndo] = useState<Stay[] | null>(null);
  const [details, setDetails] = useState<Stay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (nights === 0) return null;

  function offerUndo(before: Stay[], from: number, n: number, id?: string) {
    const touched = before.some((s) => s.id !== id && s.from < from + n && s.from + s.nights > from);
    if (!touched) return;
    setUndo(before);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndo(null), 6000);
  }

  async function save(input: Parameters<typeof setStay>[0], row: number) {
    const before = stays;
    setBusy(row);
    setError(null);
    const res = await setStay(input);
    setBusy(null);
    if (!res.ok) return setError(res.error ?? "Couldn't save the stay.");
    offerUndo(before, input.from, input.nights, input.id ?? undefined);
    router.refresh();
  }

  async function fill(night: number, text: string) {
    setEditing(null);
    const v = text.trim();
    if (!v) return;
    const url = httpUrl(v) ?? (/^[\w-]+(\.[\w-]+)+\//.test(v) ? httpUrl(`https://${v}`) : null);
    if (url) {
      setBusy(night);
      const p = await readApi("getLinkPreview", url).catch(() => null);
      await save(
        { eventId, from: night, nights: 1, name: p?.title || p?.site || new URL(url).hostname, url, image: p?.image ?? null, site: p?.site ?? new URL(url).hostname },
        night,
      );
    } else {
      await save({ eventId, from: night, nights: 1, name: v }, night);
    }
  }

  const rows: React.ReactNode[] = [];
  for (let night = 0; night < nights; ) {
    // A fresh constant per row: the click handlers below must not see the loop move on.
    const n = night;
    const s = stays.find((x) => x.from === n);
    const span = s ? Math.min(s.nights, nights - n) : 1;
    rows.push(
      <div key={n} className="flex border-t border-neutral-100 first:border-t-0">
        <div className="w-[52px] shrink-0 pl-3.5">
          {Array.from({ length: span }, (_, i) => {
            const ymd = addDays(start, n + i);
            return (
              <div key={i} className="flex flex-col justify-center text-[13px] font-bold leading-tight text-neutral-600" style={{ height: ROW }}>
                {fmt(ymd, { weekday: "short" })}
                <span className="font-medium text-neutral-400">{fmt(ymd, { day: "numeric" })}</span>
              </div>
            );
          })}
        </div>
        <div className="min-w-0 flex-1 py-1.5 pl-1.5 pr-3" style={{ height: span * ROW }}>
          {s ? (
            <StayBlock
              stay={s}
              maxNights={nights - s.from}
              busy={busy === n}
              onResize={(k) => save({ ...fieldsOf(s), eventId, nights: k }, n)}
              onDetails={() => setDetails(s)}
              onClear={async () => {
                setBusy(n);
                await removeTripItem(eventId, s.id);
                setBusy(null);
                router.refresh();
              }}
            />
          ) : editing === n ? (
            <input
              autoFocus
              aria-label="Stay name or link"
              onBlur={(e) => fill(n, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") setEditing(null);
              }}
              className="h-full w-full rounded-xl border-[1.5px] border-fuchsia-700 bg-white px-3 text-[15px] text-neutral-900 outline-none"
            />
          ) : (
            <button
              type="button"
              aria-label={`Add where you're staying ${fmt(addDays(start, n), { weekday: "long", month: "short", day: "numeric" })}`}
              onClick={() => setEditing(n)}
              className="flex h-full w-full items-center justify-center rounded-xl border-[1.5px] border-dashed border-neutral-200 transition hover:border-neutral-300"
            >
              {busy === n && <Loader2 className="h-4 w-4 animate-spin text-neutral-400" />}
            </button>
          )}
        </div>
      </div>,
    );
    night += span;
  }

  return (
    <section>
      <SectionTitle icon={BedDouble}>Stays</SectionTitle>
      <div className={`${CARD} overflow-hidden py-1`}>
        {rows}
        <p className="border-t border-neutral-100 px-3.5 pb-1.5 pt-2.5 text-[13px] text-neutral-400">
          Checkout {fmt(addDays(start, days - 1), { weekday: "short", month: "short", day: "numeric" })}
        </p>
      </div>
      {error && <p className="mt-2 text-[13px] font-medium text-rose-700">{error}</p>}
      {details && (
        <StayDetails
          stay={details}
          onClose={() => setDetails(null)}
          onSave={async (patch) => {
            const res = await setStay({ ...fieldsOf(details), ...patch, eventId });
            if (!res.ok) return res.error ?? "Couldn't save.";
            setDetails(null);
            router.refresh();
            return null;
          }}
        />
      )}
      {undo && (
        <div className="fixed inset-x-0 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4">
          <div className="flex items-center gap-4 rounded-full bg-neutral-900 py-2.5 pl-5 pr-2.5 text-[14px] text-white shadow-lg">
            Replaced a stay
            <button
              type="button"
              onClick={async () => {
                const before = undo;
                setUndo(null);
                await restoreStays(eventId, before);
                router.refresh();
              }}
              className="rounded-full bg-white/15 px-3 py-1 font-bold"
            >
              Undo
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function StayBlock({
  stay,
  maxNights,
  busy,
  onResize,
  onClear,
  onDetails,
}: {
  stay: Stay;
  maxNights: number;
  busy: boolean;
  onResize: (nights: number) => void;
  onClear: () => void;
  onDetails: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const shown = drag ?? stay.nights;

  function nightsAt(clientY: number) {
    const top = ref.current?.getBoundingClientRect().top ?? 0;
    return Math.max(1, Math.min(maxNights, Math.round((clientY - top + 6) / ROW)));
  }

  return (
    <div className="relative h-full">
      <div
        ref={ref}
        className={`absolute inset-x-0 top-0 z-10 flex gap-2.5 rounded-xl border px-2.5 pb-3 pt-1.5 transition-shadow ${
          drag !== null ? "border-fuchsia-700 bg-[#FBF3EC] shadow-[0_10px_24px_rgba(80,50,35,0.18)]" : "border-[#EBDCCD] bg-[#FBF3EC]"
        }`}
        style={{ height: shown * ROW - 12 }}
      >
        {stay.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={stay.image} alt="" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-neutral-900">{stay.name}</p>
          <p className="truncate text-[13px] text-neutral-500">
            {shown} {shown === 1 ? "night" : "nights"}
            {stay.links.length + stay.photos.length > 0 && (
              <span className="ml-1.5 inline-flex items-center gap-0.5 align-[-2px]">
                <Paperclip className="h-3 w-3" />
                {stay.links.length + stay.photos.length}
              </span>
            )}
            {stay.url && (
              <>
                {" · "}
                <a href={stay.url} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-neutral-300 underline-offset-2">
                  {stay.site || new URL(stay.url).hostname}
                </a>
              </>
            )}
          </p>
        </div>
        {busy ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-neutral-400" />
        ) : (
          <span className="-mr-1 -mt-0.5 flex shrink-0">
            <button type="button" aria-label="Details: links, screenshots, notes" onClick={onDetails} className="h-7 w-7 rounded-full text-neutral-500 hover:bg-black/5">
              <MoreHorizontal className="mx-auto h-4 w-4" />
            </button>
            <button type="button" aria-label="Remove this stay" onClick={onClear} className="h-7 w-7 rounded-full text-neutral-400 hover:bg-black/5 hover:text-rose-700">
              <Trash2 className="mx-auto h-[15px] w-[15px]" />
            </button>
          </span>
        )}
        {/* Drag this edge down (or up) to cover more or fewer nights. */}
        <span
          role="slider"
          aria-label="Nights"
          aria-valuemin={1}
          aria-valuemax={maxNights}
          aria-valuenow={shown}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && stay.nights < maxNights) onResize(stay.nights + 1);
            if (e.key === "ArrowUp" && stay.nights > 1) onResize(stay.nights - 1);
          }}
          onPointerDown={(e) => {
            e.preventDefault();
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            setDrag(stay.nights);
          }}
          onPointerMove={(e) => drag !== null && setDrag(nightsAt(e.clientY))}
          onPointerUp={() => {
            const k = drag;
            setDrag(null);
            if (k !== null && k !== stay.nights) onResize(k);
          }}
          onPointerCancel={() => setDrag(null)}
          className="absolute inset-x-0 bottom-0 flex h-5 cursor-ns-resize touch-none items-end justify-center pb-1.5"
        >
          <span className="h-1 w-8 rounded-full bg-[#D3BFAC]" />
        </span>
      </div>
    </div>
  );
}

/** Everything about one stay: the name, a note (confirmation, check-in), links, and reservation screenshots. */
function StayDetails({
  stay,
  onClose,
  onSave,
}: {
  stay: Stay;
  onClose: () => void;
  onSave: (patch: { name: string; note: string | null; links: string[]; photos: string[] }) => Promise<string | null>;
}) {
  const [name, setName] = useState(stay.name);
  const [note, setNote] = useState(stay.note ?? "");
  const [links, setLinks] = useState<string[]>(stay.url ? [stay.url, ...stay.links.filter((l) => l !== stay.url)] : stay.links);
  const [photos, setPhotos] = useState<string[]>(stay.photos);
  const [draft, setDraft] = useState("");
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function addLink() {
    const v = draft.trim();
    const url = httpUrl(v) ?? httpUrl(`https://${v}`);
    if (!v) return;
    if (!url) return setError("That doesn't look like a link.");
    setError(null);
    if (!links.includes(url)) setLinks([...links, url]);
    setDraft("");
  }
  async function addPhotos(files: FileList) {
    setUploading(true);
    setError(null);
    try {
      const paths: string[] = [];
      for (const f of [...files].slice(0, 8 - photos.length)) paths.push(await uploadChatPhoto(f));
      setPhotos((p) => [...p, ...paths]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add that screenshot.");
    } finally {
      setUploading(false);
    }
  }
  async function save() {
    if (!name.trim()) return setError("Give the stay a name.");
    setSaving(true);
    // The main link stays the one the card shows; the rest are extras.
    const err = await onSave({ name: name.trim(), note: note.trim() || null, links: links.filter((l) => l !== stay.url), photos });
    setSaving(false);
    if (err) setError(err);
  }
  const host = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "");
    } catch {
      return u;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30" onClick={onClose}>
      <div
        role="dialog"
        aria-label="Stay details"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-[22px] bg-[#FFFCF8] px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3"
      >
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-neutral-200" />
        <div className="flex items-center justify-between">
          <h3 className="text-[17px] font-bold text-neutral-900">Stay details</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="-mr-2 h-9 w-9 rounded-full text-neutral-500 hover:bg-neutral-100">
            <X className="mx-auto h-5 w-5" />
          </button>
        </div>

        <label className="mt-2 block border-b border-neutral-100 py-2">
          <span className="block text-[12px] font-bold text-neutral-500">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className="w-full bg-transparent text-[16px] text-neutral-900 outline-none" />
        </label>
        <label className="block border-b border-neutral-100 py-2">
          <span className="block text-[12px] font-bold text-neutral-500">Notes</span>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="Confirmation #, check-in time, door code…"
            className="w-full resize-none bg-transparent text-[16px] text-neutral-900 outline-none [field-sizing:content] placeholder:text-neutral-300"
          />
        </label>

        <p className="mt-4 text-[12px] font-bold text-neutral-500">Links</p>
        <ul className="mt-1">
          {links.map((l) => (
            <li key={l} className="flex items-center gap-2 border-b border-neutral-100 py-2">
              <a href={l} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 truncate text-[15px] text-neutral-900 underline decoration-neutral-300 underline-offset-2">
                {host(l)}
                <span className="text-neutral-400">{l.replace(/^https?:\/\/[^/]+/, "").slice(0, 40)}</span>
              </a>
              <button type="button" aria-label="Remove link" onClick={() => setLinks(links.filter((x) => x !== l))} className="h-7 w-7 rounded-full text-neutral-400 hover:bg-neutral-100">
                <X className="mx-auto h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 border-b border-neutral-100 py-1.5">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addLink()}
            placeholder="Paste a link"
            className="min-w-0 flex-1 bg-transparent text-[16px] text-neutral-900 outline-none placeholder:text-neutral-300"
          />
          {draft.trim() && (
            <button type="button" onClick={addLink} className="text-[14px] font-bold text-fuchsia-800">
              Add
            </button>
          )}
        </div>

        <p className="mt-4 text-[12px] font-bold text-neutral-500">Screenshots</p>
        <div className="mt-2 grid grid-cols-4 gap-2">
          {photos.map((p) => {
            const url = publicImageUrl(p);
            return (
              <div key={p} className="relative aspect-square overflow-hidden rounded-xl bg-neutral-100">
                {url && (
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="Reservation screenshot" className="h-full w-full object-cover" />
                  </a>
                )}
                <button
                  type="button"
                  aria-label="Remove screenshot"
                  onClick={() => setPhotos(photos.filter((x) => x !== p))}
                  className="absolute right-1 top-1 h-6 w-6 rounded-full bg-black/55 text-white"
                >
                  <X className="mx-auto h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
          {photos.length < 8 && (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex aspect-square items-center justify-center rounded-xl border-[1.5px] border-dashed border-neutral-200 text-neutral-500"
              aria-label="Add a screenshot"
            >
              {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) addPhotos(e.target.files);
            e.target.value = "";
          }}
        />
        <p className="mt-2 text-[12px] text-neutral-400">Everyone on the trip can see these.</p>

        {error && <p className="mt-3 text-[13px] font-medium text-rose-700">{error}</p>}
        <div className="mt-4 flex items-center justify-end gap-4">
          <button type="button" onClick={onClose} className="text-[15px] text-neutral-500">
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || uploading}
            className="flex h-11 items-center gap-2 rounded-xl bg-neutral-900 px-6 text-[15px] font-bold text-white disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
