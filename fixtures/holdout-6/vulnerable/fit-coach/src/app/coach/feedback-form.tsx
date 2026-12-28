"use client";

import { useState, useTransition } from "react";
import { saveFeedback } from "./actions";

export function FeedbackForm({ checkInId }: { checkInId: string }) {
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();
  return (
    <div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} />
      <button disabled={pending} onClick={() => startTransition(async () => { await saveFeedback(checkInId, text); })}>
        Send feedback
      </button>
    </div>
  );
}
