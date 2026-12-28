"use client";

import { useState } from "react";
import { acceptInvite } from "./actions";

export function AcceptButton({ token }: { token: string }) {
  const [message, setMessage] = useState("");
  return (
    <>
      <button onClick={async () => setMessage((await acceptInvite(token))?.message ?? "")}>초대 수락</button>
      <p>{message}</p>
    </>
  );
}
