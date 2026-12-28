"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

type Comment = { id: string; body: string; created_at: string };

export function Comments({ postId }: { postId: string }) {
  const [items, setItems] = useState<Comment[]>([]);
  useEffect(() => {
    supabase
      .from("comments")
      .select("id, body, created_at")
      .eq("post_id", postId)
      .order("created_at")
      .then(({ data }) => setItems(data ?? []));
  }, [postId]);
  return <ul>{items.map((c) => <li key={c.id}>{c.body}</li>)}</ul>;
}
