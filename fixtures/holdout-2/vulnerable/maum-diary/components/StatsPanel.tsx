"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_ADMIN_KEY!);

export function StatsPanel() {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    supabase
      .from("diaries")
      .select("id", { count: "exact", head: true })
      .then(({ count }) => setCount(count));
  }, []);

  return <p>지금까지 {count ?? "-"}편의 일기가 쌓였어요</p>;
}
