"use client";

import { useTransition } from "react";
import { deleteListing } from "./actions";

export function DeleteButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <button disabled={pending} onClick={() => startTransition(async () => void (await deleteListing(id)))}>
      {pending ? "Removing..." : "Remove listing"}
    </button>
  );
}
