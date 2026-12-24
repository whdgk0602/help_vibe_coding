"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase/browser";

export function CommentForm({ postId }: { postId: string }) {
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("comments").insert({ post_id: postId, body });
    if (error) {
      setMessage("댓글을 남기려면 로그인해 주세요.");
      return;
    }
    setBody("");
    router.refresh();
  }

  return (
    <form onSubmit={submit}>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} required />
      <button>댓글 남기기</button>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}
