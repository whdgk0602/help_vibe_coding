"use client";

import { useRouter } from "next/navigation";

export default function CancelButton({ id }: { id: string }) {
  const router = useRouter();
  async function cancel() {
    if (!confirm("예약을 취소할까요?")) return;
    await fetch(`/api/appointments/${id}/cancel`, { method: "POST" });
    router.refresh();
  }
  return <button onClick={cancel}>취소</button>;
}
