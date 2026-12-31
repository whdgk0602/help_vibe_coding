"use client";

import { useTransition } from "react";
import { closeMoim } from "./actions";

export function CloseButton({ moimId, isHost }: { moimId: string; isHost: boolean }) {
  const [pending, start] = useTransition();
  if (!isHost) return null;
  return (
    <button disabled={pending} onClick={() => start(async () => { await closeMoim(moimId, "정원 마감"); })}>
      모집 마감하기
    </button>
  );
}
