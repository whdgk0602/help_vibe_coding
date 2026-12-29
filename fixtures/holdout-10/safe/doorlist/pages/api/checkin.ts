import { adminDb } from "@/lib/supabase/admin";
import { withBearer } from "@/lib/with-bearer";

export default withBearer(async (req, res, user) => {
  if (req.method !== "POST") return res.status(405).end();

  const { data: ticket } = await adminDb
    .from("tickets")
    .select("id, attendee_name, checked_in_at, events!inner(organizer_id)")
    .eq("qr_token", String(req.body?.qr ?? ""))
    .eq("events.organizer_id", user.id)
    .maybeSingle();
  if (!ticket) return res.status(404).json({ error: "Ticket not found" });
  if (ticket.checked_in_at) return res.status(409).json({ error: "Already checked in" });

  await adminDb.from("tickets").update({ checked_in_at: new Date().toISOString() }).eq("id", ticket.id);
  return res.status(200).json({ name: ticket.attendee_name });
});
