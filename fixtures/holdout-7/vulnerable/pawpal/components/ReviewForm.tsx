"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabaseClient";

export function ReviewForm({ sitterId }: { sitterId: string }) {
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return alert("Please sign in first");
    await supabase.from("reviews").insert({ sitter_id: sitterId, reviewer_id: user.id, rating, body });
    setBody("");
  }

  return (
    <form onSubmit={submit}>
      <input type="number" min={1} max={5} value={rating} onChange={(e) => setRating(Number(e.target.value))} />
      <textarea value={body} onChange={(e) => setBody(e.target.value)} />
      <button>Post review</button>
    </form>
  );
}
