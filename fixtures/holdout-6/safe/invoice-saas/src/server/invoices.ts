import "server-only";
import { adminDb } from "./admin";

export type InvoiceRow = {
  id: string;
  number: string;
  client_name: string;
  amount_cents: number;
  due_on: string;
  paid_at: string | null;
};

/** Flags invoices that are overdue and have not been reminded yet. */
export async function markOverdueReminded(today: string) {
  const { data, error } = await adminDb()
    .from("invoices")
    .update({ reminded_at: new Date().toISOString() })
    .lt("due_on", today)
    .is("paid_at", null)
    .is("reminded_at", null)
    .select("id");
  if (error) throw error;
  return data.length;
}
