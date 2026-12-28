"use client";

import { useState } from "react";
import { createBrowser } from "@/lib/supabase";

type Doc = { id: string; title: string; body: string };

export function DocumentEditor({ doc }: { doc: Doc }) {
  const [body, setBody] = useState(doc.body);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const supabase = createBrowser();
    await supabase
      .from("documents")
      .update({ body, updated_at: new Date().toISOString() })
      .eq("id", doc.id);
    setSaving(false);
  }

  return (
    <section>
      <h2>{doc.title}</h2>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} onBlur={save} />
      {saving && <span>Saving…</span>}
    </section>
  );
}
