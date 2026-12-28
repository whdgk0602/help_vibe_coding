import { db } from "./db";

export type Recipe = { id: number; title: string; body: string; view_count: number };

export async function getRecipe(id: number) {
  const { data } = await db().from("recipes").select("id, title, body, view_count").eq("id", id).single();
  return data as Recipe | null;
}

export async function bumpViews(recipe: Recipe) {
  await db().from("recipes").update({ view_count: recipe.view_count + 1 }).eq("id", recipe.id);
}
