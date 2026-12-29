"use client";

import { useTransition } from "react";
import { removeMember } from "./actions";

export function MemberRow(props: { workspaceId: string; userId: string; label: string; canRemove: boolean }) {
  const [pending, start] = useTransition();
  return (
    <li>
      {props.label}
      {props.canRemove && (
        <button
          disabled={pending}
          onClick={() => start(() => removeMember({ workspaceId: props.workspaceId, userId: props.userId }))}
        >
          Remove
        </button>
      )}
    </li>
  );
}
