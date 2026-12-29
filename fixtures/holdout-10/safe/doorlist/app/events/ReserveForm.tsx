"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase/browser";

export function ReserveForm({ eventId }: { eventId: string }) {
  const [message, setMessage] = useState("");

  async function reserve(formData: FormData) {
    const { error } = await supabase.rpc("reserve_ticket", {
      p_event_id: eventId,
      p_name: String(formData.get("name")),
      p_email: String(formData.get("email")),
    });
    setMessage(error ? error.message : "You're on the list!");
  }

  return (
    <form action={reserve}>
      <input name="name" required />
      <input name="email" type="email" required />
      <button>Reserve</button>
      <p>{message}</p>
    </form>
  );
}
