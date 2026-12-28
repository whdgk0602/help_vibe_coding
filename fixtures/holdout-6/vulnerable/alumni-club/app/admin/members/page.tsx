"use client";

import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY!,
);

type Member = { id: string; name: string; cohort: number; phone: string | null };

export default function AdminMembersPage() {
  const [members, setMembers] = useState<Member[]>([]);

  useEffect(() => {
    supabase.from("members").select("id, name, cohort, phone").then(({ data }) => setMembers(data ?? []));
  }, []);

  return (
    <main>
      <h1>회원 관리</h1>
      <a href="/api/members/export">엑셀로 내려받기</a>
      <table>
        <tbody>
          {members.map((m) => (
            <tr key={m.id}><td>{m.cohort}기</td><td>{m.name}</td><td>{m.phone}</td></tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
