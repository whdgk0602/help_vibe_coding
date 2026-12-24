"use client";

import { useEffect, useState } from "react";

type Report = { id: number; reason: string; listings: { id: number; title: string; seller_id: string } };

export default function AdminReportsPage() {
  const [reports, setReports] = useState<Report[]>([]);

  useEffect(() => {
    fetch("/api/admin/reports")
      .then((res) => res.json())
      .then(setReports);
  }, []);

  async function handle(report: Report, block: boolean) {
    await fetch("/api/admin/reports", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reportId: report.id, sellerId: report.listings.seller_id, block }),
    });
    setReports((prev) => prev.filter((r) => r.id !== report.id));
  }

  return (
    <table>
      <tbody>
        {reports.map((r) => (
          <tr key={r.id}>
            <td>{r.listings.title}</td>
            <td>{r.reason}</td>
            <td>
              <button onClick={() => handle(r, false)}>무시</button>
              <button onClick={() => handle(r, true)}>판매자 정지</button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
