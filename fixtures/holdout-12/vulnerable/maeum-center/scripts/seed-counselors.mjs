// 사용법: node scripts/seed-counselors.mjs
import { createClient } from "@supabase/supabase-js";

const supabase = createClient("https://maeumcenter.supabase.co", "{{SB_SECRET}}");

const counselors = [
  { name: "김서윤", specialty: "청소년 상담", sort_order: 1 },
  { name: "박도현", specialty: "부부 상담", sort_order: 2 },
];

const { error } = await supabase.from("counselor_profiles").insert(counselors);
if (error) {
  console.error(error);
  process.exit(1);
}
console.log(`${counselors.length}명 등록 완료`);
