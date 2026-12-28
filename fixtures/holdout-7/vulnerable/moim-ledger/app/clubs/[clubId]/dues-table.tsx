"use client";

import { useRouter } from "next/navigation";

type Due = { id: number; month: string; amount: number; paid_at: string | null };

export function DuesTable({ clubId, dues }: { clubId: string; dues: Due[] }) {
  const router = useRouter();
  async function toggle(due: Due) {
    await fetch(`/api/clubs/${clubId}/dues`, {
      method: "PATCH",
      body: JSON.stringify({ dueId: due.id, paid: !due.paid_at }),
    });
    router.refresh();
  }
  return (
    <ul>
      {dues.map((d) => (
        <li key={d.id}>
          {d.month} {d.amount.toLocaleString()}원
          <button onClick={() => toggle(d)}>{d.paid_at ? "납부 취소" : "납부 완료"}</button>
        </li>
      ))}
    </ul>
  );
}
