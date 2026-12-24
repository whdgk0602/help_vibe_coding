import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return new Response("로그인이 필요합니다", { status: 401 });

  const sub = await request.json();
  const { error: insertError } = await supabase.from("push_subscriptions").insert({
    user_id: data.user.id,
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth_token: sub.keys.auth,
  });

  return insertError ? new Response("저장 실패", { status: 500 }) : new Response(null, { status: 201 });
}
