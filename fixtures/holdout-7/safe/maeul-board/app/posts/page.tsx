"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/browser";

type Post = { id: number; title: string; created_at: string };

export default function PostsPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  useEffect(() => {
    supabase
      .from("posts")
      .select("id, title, created_at")
      .order("id", { ascending: false })
      .limit(30)
      .then(({ data }) => setPosts(data ?? []));
  }, []);
  return <ul>{posts.map((p) => <li key={p.id}><a href={`/posts/${p.id}`}>{p.title}</a></li>)}</ul>;
}
