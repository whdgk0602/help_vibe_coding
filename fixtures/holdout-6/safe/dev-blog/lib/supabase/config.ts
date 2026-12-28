// 공개용 키라 저장소에 올려도 됩니다. 접근 제어는 RLS가 담당합니다.
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://devblog.supabase.co";
export const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "{{SB_PUBLISHABLE}}";
