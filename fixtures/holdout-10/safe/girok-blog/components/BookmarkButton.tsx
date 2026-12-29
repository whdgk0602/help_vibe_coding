"use client";

import { useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase-browser";

export function BookmarkButton({ postId, initial }: { postId: number; initial: boolean }) {
  const [saved, setSaved] = useState(initial);

  const toggle = async () => {
    const supabase = getBrowserSupabase();
    const { error } = saved
      ? await supabase.from("bookmarks").delete().eq("post_id", postId)
      : await supabase.from("bookmarks").insert({ post_id: postId });
    if (!error) setSaved(!saved);
  };

  return <button onClick={toggle}>{saved ? "저장됨" : "저장"}</button>;
}
