import { notFound } from "next/navigation";
import { CommentForm } from "@/components/CommentForm";
import { createClient } from "@/lib/supabase/server";

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: post } = await supabase
    .from("posts")
    .select("id, title, body, comments(id, body, created_at)")
    .eq("slug", slug)
    .maybeSingle();
  if (!post) notFound();

  return (
    <article>
      <h1>{post.title}</h1>
      <div>{post.body}</div>
      <ul>{post.comments.map((c) => <li key={c.id}>{c.body}</li>)}</ul>
      <CommentForm postId={post.id} />
    </article>
  );
}
