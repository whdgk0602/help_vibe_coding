"use client";

import { useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export function SaveButton({ recipeId }: { recipeId: string }) {
  const [saved, setSaved] = useState(false);
  async function save() {
    const supabase = createBrowserClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    );
    const { error } = await supabase.from("saved_recipes").upsert({ recipe_id: recipeId });
    if (!error) setSaved(true);
  }
  return <button onClick={save} disabled={saved}>{saved ? "Saved" : "Save"}</button>;
}
