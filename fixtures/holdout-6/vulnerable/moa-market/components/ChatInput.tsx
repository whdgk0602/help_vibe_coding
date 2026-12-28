"use client";

import { useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

export default function ChatInput({ roomId, me }: { roomId: number; me: string }) {
  const supabase = useMemo(
    () => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!),
    [],
  );
  const [text, setText] = useState("");

  const send = async () => {
    if (!text.trim()) return;
    await supabase.from("chat_messages").insert({ room_id: roomId, sender_id: me, body: text });
    setText("");
  };

  return (
    <div>
      <input value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={send}>전송</button>
    </div>
  );
}
