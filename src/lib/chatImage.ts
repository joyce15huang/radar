// Client: shrink a photo for chat (longest side 1600px, JPEG) and upload it.
import { createClient } from "@/lib/supabase/client";
import { POST_IMAGES_BUCKET } from "@/lib/storage";

async function shrink(file: File, max = 1600): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? file), "image/jpeg", 0.85));
}

/** Upload a chat photo; returns its storage path ("<login id>/<uuid>.jpg"). */
export async function uploadChatPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("That isn't a photo.");
  if (file.size > 25 * 1024 * 1024) throw new Error("That photo is too big.");
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("You're not signed in.");
  const path = `${user.id}/${crypto.randomUUID()}.jpg`;
  const blob = await shrink(file);
  const up = await supabase.storage.from(POST_IMAGES_BUCKET).upload(path, blob, {
    cacheControl: "31536000",
    contentType: "image/jpeg",
    upsert: false,
  });
  if (up.error) throw new Error(up.error.message);
  return path;
}
