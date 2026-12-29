"use client";

import { createClient } from "@supabase/supabase-js";
import { useEffect, useMemo, useState } from "react";

type Row = { id: string; title: string; status: string };

export function LiveFeed({ url, apiKey }: { url: string; apiKey: string }) {
  const client = useMemo(() => createClient(url, apiKey), [url, apiKey]);
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    const channel = client
      .channel("requests")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "maintenance_requests" },
        (payload) => setRows((prev) => [payload.new as Row, ...prev].slice(0, 50)),
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [client]);

  return <ul>{rows.map((r) => <li key={r.id}>{r.title} ({r.status})</li>)}</ul>;
}
