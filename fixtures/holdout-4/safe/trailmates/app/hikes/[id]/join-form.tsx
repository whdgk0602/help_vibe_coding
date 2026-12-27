"use client";

import { useFormState } from "react-dom";
import { joinHike } from "./actions";

export function JoinForm({ hikeId }: { hikeId: string }) {
  const [state, action] = useFormState(joinHike.bind(null, hikeId), { message: "" });
  return (
    <form action={action}>
      <input name="note" placeholder="Anything the host should know?" />
      <button>Join hike</button>
      <p>{state.message}</p>
    </form>
  );
}
