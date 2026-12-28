import RecipeView from "@/components/RecipeView";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RecipeView id={Number(id)} />;
}
