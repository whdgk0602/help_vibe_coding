"use server";

import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { adminDb } from "@/lib/db/admin";

export async function leaveService() {
  const { db, user } = await requireUser();
  await adminDb.auth.admin.deleteUser(user.id);
  await db.auth.signOut();
  redirect("/");
}
