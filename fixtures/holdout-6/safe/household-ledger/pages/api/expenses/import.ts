import type { NextApiRequest, NextApiResponse } from "next";
import { createClient } from "@supabase/supabase-js";
import { admin } from "@/lib/supabase/admin";

// 모바일 앱에서 카드 내역을 한 번에 올릴 때 사용
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const token = req.headers.authorization?.replace(/^Bearer /, "");
  if (!token) return res.status(401).json({ message: "토큰이 없습니다." });

  const { data: { user }, error: authError } = await admin.auth.getUser(token);
  if (authError || !user) return res.status(401).json({ message: "로그인이 필요합니다." });

  // 저장은 사용자 권한으로 해서 RLS가 그대로 적용되게 한다
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const rows = (req.body.items as { amount: number; memo: string; date: string }[]).map((i) => ({
    household_id: req.body.householdId,
    paid_by: user.id,
    amount: i.amount,
    memo: i.memo,
    spent_on: i.date,
  }));
  const { error } = await db.from("expenses").insert(rows);
  if (error) return res.status(400).json({ message: "등록하지 못했습니다." });
  return res.status(201).json({ count: rows.length });
}
