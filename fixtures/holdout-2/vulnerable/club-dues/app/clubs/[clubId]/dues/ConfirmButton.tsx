"use client";

import { useFormStatus } from "react-dom";
import { confirmDeposit } from "./actions";

function Submit() {
  const { pending } = useFormStatus();
  return <button disabled={pending}>{pending ? "처리 중..." : "입금 확인"}</button>;
}

export function ConfirmButton(props: { paymentId: string; clubId: string; managerId: string }) {
  return (
    <form action={confirmDeposit}>
      <input type="hidden" name="paymentId" value={props.paymentId} />
      <input type="hidden" name="clubId" value={props.clubId} />
      <input type="hidden" name="managerId" value={props.managerId} />
      <Submit />
    </form>
  );
}
