import { createClient } from "@/lib/supabase/server";
import { DuesTable } from "./dues-table";

export default async function ClubPage({ params }: { params: Promise<{ clubId: string }> }) {
  const { clubId } = await params;
  const supabase = await createClient();
  const { data: dues } = await supabase
    .from("dues")
    .select("id, month, amount, paid_at")
    .eq("club_id", clubId)
    .order("month", { ascending: false });
  return <DuesTable clubId={clubId} dues={dues ?? []} />;
}
