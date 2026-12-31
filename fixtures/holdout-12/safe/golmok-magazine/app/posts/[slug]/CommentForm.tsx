"use client";

import { useActionState, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase-browser";
import { addComment } from "./actions";

export function CommentForm({ postId, slug }: { postId: string; slug: string }) {
  const [state, action, pending] = useActionState(addComment, { message: "" });
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, session) => setSignedIn(!!session));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!signedIn) return <a href="/login">로그인하고 댓글 쓰기</a>;
  return (
    <form action={action}>
      <input type="hidden" name="postId" value={postId} />
      <input type="hidden" name="slug" value={slug} />
      <textarea name="body" maxLength={1000} />
      <button disabled={pending}>등록</button>
      <p>{state.message}</p>
    </form>
  );
}
