"use client";

import { useTransition } from "react";
import { deleteAccount } from "@/app/settings/actions";

export function DeleteAccountButton() {
  const [pending, startTransition] = useTransition();

  return (
    <button
      disabled={pending}
      onClick={() => {
        if (confirm("Delete your account and all recipes?")) {
          startTransition(() => deleteAccount());
        }
      }}
    >
      Delete account
    </button>
  );
}
