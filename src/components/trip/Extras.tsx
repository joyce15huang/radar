"use client";

import { useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { uploadChatPhoto } from "@/lib/chatImage";
import { publicImageUrl } from "@/lib/storage";
import { httpUrl } from "@/lib/trip";

export interface ExtrasValue {
  note: string;
  links: string[];
  photos: string[];
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

/** Notes, links and screenshots (booking confirmations, tickets…). Used by plans and tours. */
export function ExtrasFields({ value, onChange, onBusy }: { value: ExtrasValue; onChange: (v: ExtrasValue) => void; onBusy?: (b: boolean) => void }) {
  const [draft, setDraft] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function addLink() {
    const v = draft.trim();
    if (!v) return;
    const url = httpUrl(v) ?? httpUrl(`https://${v}`);
    if (!url) return setError("That doesn't look like a link.");
    setError(null);
    if (!value.links.includes(url)) onChange({ ...value, links: [...value.links, url] });
    setDraft("");
  }
  async function addPhotos(files: FileList) {
    setUploading(true);
    onBusy?.(true);
    setError(null);
    try {
      const paths: string[] = [];
      for (const f of [...files].slice(0, 8 - value.photos.length)) paths.push(await uploadChatPhoto(f));
      onChange({ ...value, photos: [...value.photos, ...paths] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't add that screenshot.");
    } finally {
      setUploading(false);
      onBusy?.(false);
    }
  }

  return (
    <div>
      <label className="block border-b border-neutral-100 py-2">
        <span className="block text-[12px] font-bold text-neutral-500">Notes</span>
        <textarea
          value={value.note}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          maxLength={500}
          rows={2}
          className="w-full resize-none bg-transparent text-[16px] text-neutral-900 outline-none [field-sizing:content]"
        />
      </label>

      <p className="mt-3 text-[12px] font-bold text-neutral-500">Links</p>
      <ul>
        {value.links.map((l) => (
          <li key={l} className="flex items-center gap-2 border-b border-neutral-100 py-2">
            <a href={l} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 truncate text-[15px] text-neutral-900 underline decoration-neutral-300 underline-offset-2">
              {hostOf(l)}
            </a>
            <button
              type="button"
              aria-label="Remove link"
              onClick={() => onChange({ ...value, links: value.links.filter((x) => x !== l) })}
              className="h-7 w-7 rounded-full text-neutral-400 hover:bg-neutral-100"
            >
              <X className="mx-auto h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-2 border-b border-neutral-100 py-1.5">
        <input
          value={draft}
          aria-label="Add a link"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addLink();
            }
          }}
          onBlur={addLink}
          className="min-w-0 flex-1 bg-transparent text-[16px] text-neutral-900 outline-none"
        />
      </div>

      <p className="mt-3 text-[12px] font-bold text-neutral-500">Screenshots</p>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {value.photos.map((p) => {
          const url = publicImageUrl(p);
          return (
            <div key={p} className="relative aspect-square overflow-hidden rounded-xl bg-neutral-100">
              {url && (
                <a href={url} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="Screenshot" className="h-full w-full object-cover object-top" />
                </a>
              )}
              <button
                type="button"
                aria-label="Remove screenshot"
                onClick={() => onChange({ ...value, photos: value.photos.filter((x) => x !== p) })}
                className="absolute right-1 top-1 h-6 w-6 rounded-full bg-black/55 text-white"
              >
                <X className="mx-auto h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
        {value.photos.length < 8 && (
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
      {error && <p className="mt-2 text-[13px] font-medium text-rose-700">{error}</p>}
    </div>
  );
}
