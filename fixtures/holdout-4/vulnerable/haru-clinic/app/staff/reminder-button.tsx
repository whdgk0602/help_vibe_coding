"use client";

import { useState } from "react";

export function ReminderButton() {
  const [sent, setSent] = useState<number | null>(null);
  return (
    <button
      onClick={async () => {
        const res = await fetch("/api/reminders");
        const json = await res.json();
        setSent(json.sent);
      }}
    >
      {sent === null ? "내일 예약 문자 보내기" : `${sent}건 발송 완료`}
    </button>
  );
}
