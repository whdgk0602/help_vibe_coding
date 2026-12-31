"use client";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";

export default function SignupPage() {
  const [message, setMessage] = useState("");

  async function onSubmit(formData: FormData) {
    const supabase = createClient();
    const { error } = await supabase.auth.signUp({
      email: String(formData.get("email")),
      password: String(formData.get("password")),
      options: { data: { name: String(formData.get("name")), role: "client" } },
    });
    setMessage(error ? "가입에 실패했습니다." : "메일함을 확인해 주세요.");
  }

  return (
    <form action={onSubmit}>
      <input name="name" placeholder="이름" required />
      <input name="email" type="email" required />
      <input name="password" type="password" minLength={8} required />
      <button>가입하기</button>
      <p>{message}</p>
    </form>
  );
}
