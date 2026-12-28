"use client";

import { useRecipe } from "@/hooks/useRecipe";

export default function RecipeView({ id }: { id: number }) {
  const recipe = useRecipe(id);
  if (!recipe) return <p>Loading...</p>;
  return (
    <article>
      <h1>{recipe.title}</h1>
      <small>{recipe.view_count} views</small>
      <div>{recipe.body}</div>
    </article>
  );
}
