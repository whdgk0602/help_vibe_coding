import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase-server";
import { CommentForm } from "./CommentForm";

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await supabaseServer();
  const { data: post } = await supabase
    .from("posts")
    .select("id, title, content, comments(id, body)")
    .eq("slug", slug)
    .maybeSingle();
  if (!post) notFound();
  return (
    <article>
      <h1>{post.title}</h1>
      <div>{post.content}</div>
      <ul>{post.comments.map((c) => <li key={c.id}>{c.body}</li>)}</ul>
      <CommentForm postId={post.id} slug={slug} />
    </article>
  );
}
