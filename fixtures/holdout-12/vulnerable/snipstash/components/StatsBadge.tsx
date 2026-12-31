"use client";

import { useEffect, useState } from "react";
import { totalSnippets } from "@/lib/stats";

export function StatsBadge() {
  const [total, setTotal] = useState<number | null>(null);
  useEffect(() => {
    totalSnippets().then(setTotal);
  }, []);
  return <span className="badge">{total === null ? "…" : `${total.toLocaleString()} snippets saved`}</span>;
}
