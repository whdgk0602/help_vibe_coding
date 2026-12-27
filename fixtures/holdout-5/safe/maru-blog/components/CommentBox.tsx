"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function CommentBox({ postId }: { postId: number }) {
  const [body, setBody] = useState("");
  async function submit() {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return alert("로그인이 필요해요");
    await supabase.from("comments").insert({ post_id: postId, author_id: user.id, body });
    setBody("");
  }
  return (
    <div>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} />
      <button onClick={submit}>댓글 달기</button>
    </div>
  );
}
