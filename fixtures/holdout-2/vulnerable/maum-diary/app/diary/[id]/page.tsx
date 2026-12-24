import { notFound, redirect } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

async function deleteDiary(formData: FormData) {
  "use server";

  const id = formData.get("id") as string;
  const admin = createAdminClient();
  await admin.from("diary_comments").delete().eq("diary_id", id);
  await admin.from("diaries").delete().eq("id", id);
  redirect("/");
}

export default async function DiaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: diary } = await supabase.from("diaries").select("*").eq("id", id).maybeSingle();
  if (!diary) notFound();

  return (
    <article>
      <h1>{diary.title}</h1>
      <time>{diary.written_on}</time>
      <p>{diary.content}</p>
      {diary.user_id === user.id && (
        <form action={deleteDiary}>
          <input type="hidden" name="id" value={diary.id} />
          <button>삭제</button>
        </form>
      )}
    </article>
  );
}
