import { AccessError, requireOrgRole } from "@/lib/auth/guard";
import { createServiceClient } from "@/lib/supabase/clients";

export async function GET(req: Request, { params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  try {
    await requireOrgRole(orgId, "owner", "manager");
  } catch (e) {
    if (e instanceof AccessError) return Response.json({ error: e.message }, { status: e.status });
    throw e;
  }

  const month = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return Response.json({ error: "month must be YYYY-MM" }, { status: 400 });
  }
  const [year, m] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, m, 1)).toISOString().slice(0, 10);

  const { data, error } = await createServiceClient()
    .from("timesheets")
    .select("user_id, work_date, minutes, hourly_wage")
    .eq("org_id", orgId)
    .eq("status", "approved")
    .gte("work_date", `${month}-01`)
    .lt("work_date", next);
  if (error) return Response.json({ error: "Export failed" }, { status: 500 });

  const csv = data.map((r) => [r.user_id, r.work_date, r.minutes, r.hourly_wage].join(","));
  return new Response(["user,date,minutes,wage", ...csv].join("\n"), {
    headers: { "content-type": "text/csv; charset=utf-8" },
  });
}
