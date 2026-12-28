import { createClient } from "@supabase/supabase-js";

// 공개용 anon 키. RLS 로 보호되므로 브라우저에 있어도 된다.
const SUPABASE_URL = "https://maeul-board.example.supabase.co";
const SUPABASE_KEY = "{{ANON_JWT}}";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
