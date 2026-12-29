"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

type Applicant = { id: string; full_name: string; email: string; stage: string };
const STAGES = ["applied", "screening", "interview", "offer", "rejected"];

export default function ApplicantBoard({ jobPostId }: { jobPostId: number }) {
  const [rows, setRows] = useState<Applicant[]>([]);

  useEffect(() => {
    supabase
      .from("applicants")
      .select("id, full_name, email, stage")
      .eq("job_post_id", jobPostId)
      .then(({ data }) => setRows(data ?? []));
  }, [jobPostId]);

  const move = async (id: string, stage: string) => {
    await supabase.from("applicants").update({ stage }).eq("id", id);
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, stage } : r)));
  };

  return (
    <table>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{r.full_name}</td>
            <td>{r.email}</td>
            <td>
              <select value={r.stage} onChange={(e) => move(r.id, e.target.value)}>
                {STAGES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
