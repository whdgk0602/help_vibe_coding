import { useEffect, useState } from "react";
import { bumpViews, getRecipe, type Recipe } from "@/lib/recipes";

export function useRecipe(id: number) {
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  useEffect(() => {
    getRecipe(id).then((r) => {
      setRecipe(r);
      if (r) bumpViews(r);
    });
  }, [id]);
  return recipe;
}
