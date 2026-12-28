import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const { title, instructions, servings, ingredients = [] } = await request.json();
  const supabase = await createClient();

  // created_by defaults to auth.uid()
  const { data: recipe, error } = await supabase
    .from("recipes")
    .insert({ title, instructions, servings })
    .select("id")
    .single();
  if (error) return Response.json({ error: error.message }, { status: 400 });

  if (ingredients.length > 0) {
    await supabase.from("recipe_ingredients").insert(
      ingredients.map((i: { name: string; quantity?: string }, position: number) => ({
        recipe_id: recipe.id,
        position,
        name: i.name,
        quantity: i.quantity ?? null,
      })),
    );
  }
  return Response.json(recipe, { status: 201 });
}
