import { NextResponse } from "next/server";
import { createAdmin } from "@/lib/supabase/admin";
import { isValidSignature } from "@/lib/webhook";

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!isValidSignature(rawBody, request.headers.get("x-identity-signature"))) {
    return NextResponse.json({ message: "bad signature" }, { status: 401 });
  }
  const { memberId, result } = JSON.parse(rawBody);
  if (result === "success") {
    await createAdmin().from("members").update({ verified: true }).eq("id", memberId);
  }
  return NextResponse.json({ ok: true });
}
