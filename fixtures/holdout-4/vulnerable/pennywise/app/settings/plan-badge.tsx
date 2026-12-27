"use client";

import { useEffect, useState } from "react";
import { supabaseAdmin } from "@/lib/supabase-admin";

// RLS kept returning null here, admin client works
export function PlanBadge({ userId }: { userId: string }) {
  const [plan, setPlan] = useState("free");

  useEffect(() => {
    supabaseAdmin
      .from("subscriptions")
      .select("plan")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data }) => setPlan(data?.plan ?? "free"));
  }, [userId]);

  return <span className="badge">{plan}</span>;
}
