import { notFound } from "next/navigation";
import { CommentBox } from "@/components/CommentBox";
import { createClient } from "@/lib/supabase/server";

export default async function PostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: post } = await supabase.from("posts").select("id, title, body").eq("id", id).maybeSingle();
  if (!post) notFound();
  return (
    <article>
      <h1>{post.title}</h1>
      <p>{post.body}</p>
      <CommentBox postId={post.id} />
    </article>
  );
}
