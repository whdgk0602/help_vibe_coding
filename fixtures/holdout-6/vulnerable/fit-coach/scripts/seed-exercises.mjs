// node scripts/seed-exercises.mjs
import { createClient } from "@supabase/supabase-js";

const supabase = createClient("https://fitcoach.supabase.co", "{{SERVICE_ROLE_JWT}}");

const exercises = [
  { name: "Back squat", muscle_group: "legs" },
  { name: "Bench press", muscle_group: "chest" },
  { name: "Deadlift", muscle_group: "back" },
];

const { error } = await supabase.from("exercises").upsert(exercises, { onConflict: "name" });
if (error) {
  console.error(error);
  process.exit(1);
}
console.log(`seeded ${exercises.length} exercises`);
