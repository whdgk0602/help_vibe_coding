import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/admin";

// 링크를 받은 사람은 로그인 없이 그 일기 하나만 본다
export default async function SharedJournal({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { data: link } = await createAdminClient()
    .from("share_links")
    .select("journals(written_on, body)")
    .eq("token", token)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (!link) notFound();
  const journal = link.journals as unknown as { written_on: string; body: string };
  return (
    <article>
      <time>{journal.written_on}</time>
      <p>{journal.body}</p>
    </article>
  );
}
