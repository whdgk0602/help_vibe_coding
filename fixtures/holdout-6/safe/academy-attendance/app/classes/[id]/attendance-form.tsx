"use client";

import { useState } from "react";

type Student = { id: string; name: string };

export function AttendanceForm({ classId, students }: { classId: string; students: Student[] }) {
  const [status, setStatus] = useState<Record<string, string>>({});

  async function submit() {
    const res = await fetch("/api/attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        classId,
        records: students.map((s) => ({ studentId: s.id, status: status[s.id] ?? "present" })),
      }),
    });
    alert(res.ok ? "저장했습니다." : "저장하지 못했습니다.");
  }

  return (
    <div>
      {students.map((s) => (
        <label key={s.id}>
          {s.name}
          <select onChange={(e) => setStatus({ ...status, [s.id]: e.target.value })}>
            <option value="present">출석</option>
            <option value="late">지각</option>
            <option value="absent">결석</option>
          </select>
        </label>
      ))}
      <button onClick={submit}>저장</button>
    </div>
  );
}
