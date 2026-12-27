import "server-only";
import { redirect } from "next/navigation";
import { createSessionClient } from "@/lib/db/server";

export async function requireUser() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  return { db, user };
}
