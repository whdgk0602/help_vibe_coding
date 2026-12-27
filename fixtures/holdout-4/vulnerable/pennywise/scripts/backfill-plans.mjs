// One-off: give every existing user a free subscription row.
// Run locally with `npm run backfill`
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  "https://pennywise.supabase.co",
  "{{SB_SECRET}}"
);

const { data: profiles, error } = await supabase.from("profiles").select("id, email");
if (error) throw error;

for (const p of profiles) {
  await supabase
    .from("subscriptions")
    .upsert(
      { user_id: p.id, billing_email: p.email, plan: "free", status: "active" },
      { onConflict: "user_id", ignoreDuplicates: true }
    );
}
console.log(`Backfilled ${profiles.length} users`);
