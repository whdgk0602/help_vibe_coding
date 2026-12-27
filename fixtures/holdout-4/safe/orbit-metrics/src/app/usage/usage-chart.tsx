"use client";

import { createBrowserClient } from "@supabase/ssr";
import { useEffect, useState } from "react";

const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export function UsageChart() {
  const [total, setTotal] = useState<number | null>(null);
  useEffect(() => {
    supabase
      .from("usage_events")
      .select("id", { count: "exact", head: true })
      .then(({ count }) => setTotal(count));
  }, []);
  return <p>{total === null ? "Loading" : `${total} events in the last 90 days`}</p>;
}
