"use client";

import { useTransition } from "react";
import { setAppointmentStatus } from "./actions";

export function StatusButtons({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <div aria-busy={pending}>
      <button onClick={() => start(async () => void (await setAppointmentStatus(id, "confirmed")))}>확정</button>
      <button onClick={() => start(async () => void (await setAppointmentStatus(id, "done")))}>진료 완료</button>
      <button onClick={() => start(async () => void (await setAppointmentStatus(id, "no_show")))}>미방문</button>
    </div>
  );
}
