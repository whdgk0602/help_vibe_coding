import { createClient } from "@supabase/supabase-js";

// 총무용 명단 다운로드
export async function GET() {
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!,
  );
  const { data, error } = await admin.from("members").select("name, cohort, email, phone").order("cohort");
  if (error) return new Response(error.message, { status: 500 });

  const csv = ["이름,기수,이메일,연락처"]
    .concat(data.map((m) => [m.name, m.cohort, m.email ?? "", m.phone ?? ""].join(",")))
    .join("\n");

  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="members.csv"',
    },
  });
}
