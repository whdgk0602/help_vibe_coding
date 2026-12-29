// 사용법: node scripts/import-products.mjs products.json
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient("https://example-project.supabase.co", "{{SB_SECRET}}");

const rows = JSON.parse(await readFile(process.argv[2], "utf8"));
const { error } = await supabase.from("products").upsert(rows, { onConflict: "slug" });
if (error) {
  console.error(error);
  process.exit(1);
}
console.log(`${rows.length}개 상품 등록`);
