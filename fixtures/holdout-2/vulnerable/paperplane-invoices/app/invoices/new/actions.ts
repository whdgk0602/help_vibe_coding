"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function createInvoice(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("invoices")
    .insert({
      org_id: formData.get("orgId") as string,
      created_by: user.id,
      number: formData.get("number") as string,
      customer_name: formData.get("customerName") as string,
      customer_email: formData.get("customerEmail") as string,
      billing_address: formData.get("billingAddress") as string,
      amount_cents: Math.round(Number(formData.get("amount")) * 100),
    })
    .select("id")
    .single();

  if (error) throw new Error(error.message);
  redirect(`/invoices/${data.id}`);
}
