"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

type Sitter = { id: string; display_name: string; city: string };

export default function AdminSittersPage() {
  const [sitters, setSitters] = useState<Sitter[]>([]);

  useEffect(() => {
    supabase.from("sitters").select("id, display_name, city").then(({ data }) => setSitters(data ?? []));
  }, []);

  const remove = async (id: string) => {
    if (!confirm("Remove this sitter?")) return;
    await fetch(`/api/admin/sitters/${id}`, { method: "DELETE" });
    setSitters((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <main>
      <h1>Sitters</h1>
      {sitters.map((s) => (
        <div key={s.id}>
          {s.display_name} ({s.city}) <button onClick={() => remove(s.id)}>Remove</button>
        </div>
      ))}
    </main>
  );
}
