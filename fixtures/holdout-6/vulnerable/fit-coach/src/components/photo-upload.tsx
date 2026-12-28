"use client";

import { createClient } from "@supabase/supabase-js";

const storage = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.STORAGE_UPLOAD_KEY!,
).storage;

export function PhotoUpload({ userId, onDone }: { userId: string; onDone: (path: string) => void }) {
  async function upload(file: File) {
    const path = `${userId}/${Date.now()}-${file.name}`;
    const { error } = await storage.from("progress-photos").upload(path, file);
    if (!error) onDone(path);
  }
  return (
    <input
      type="file"
      accept="image/*"
      onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
    />
  );
}
