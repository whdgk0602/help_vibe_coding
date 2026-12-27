"use client";

import { db } from "@/lib/db/browser";

export function MedicationButton({ medicine }: { medicine: string }) {
  return (
    <button onClick={() => db.from("medication_logs").insert({ medicine }).then(() => location.reload())}>
      {medicine} 먹었어요
    </button>
  );
}
