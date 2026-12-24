"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/browser";

type Recipe = { id: string; title: string };

export function RecipeFeed() {
  const [recipes, setRecipes] = useState<Recipe[]>([]);

  useEffect(() => {
    supabase
      .from("recipes")
      .select("id, title")
      .eq("visibility", "public")
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => setRecipes(data ?? []));
  }, []);

  const like = (id: string) => fetch(`/api/recipes/${id}/like`, { method: "POST" });

  return (
    <ul>
      {recipes.map((r) => (
        <li key={r.id}>
          {r.title} <button onClick={() => like(r.id)}>Like</button>
        </li>
      ))}
    </ul>
  );
}
