"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Slot = { id: string; starts_at: string };

export function SlotPicker({ tutorId, onPick }: { tutorId: string; onPick: (id: string) => void }) {
  const [slots, setSlots] = useState<Slot[]>([]);
  useEffect(() => {
    createClient()
      .from("slots")
      .select("id, starts_at")
      .eq("tutor_id", tutorId)
      .gt("starts_at", new Date().toISOString())
      .then(({ data }) => setSlots(data ?? []));
  }, [tutorId]);
  return (
    <div>
      {slots.map((s) => (
        <button key={s.id} onClick={() => onPick(s.id)}>{new Date(s.starts_at).toLocaleString()}</button>
      ))}
    </div>
  );
}
