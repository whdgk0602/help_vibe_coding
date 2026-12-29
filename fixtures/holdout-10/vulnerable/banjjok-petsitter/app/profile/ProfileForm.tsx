"use client";

import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

type Profile = { id: string; nickname: string; phone: string | null; address: string | null };

export default function ProfileForm({ profile }: { profile: Profile }) {
  const [form, setForm] = useState(profile);
  const supabase = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );

  async function save() {
    const { id, ...changes } = form;
    await supabase.from("profiles").update(changes).eq("id", id);
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
      <input value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
      <input value={form.address ?? ""} onChange={(e) => setForm({ ...form, address: e.target.value })} />
      <button>저장</button>
    </form>
  );
}
