"use client";

import { useBookings } from "@/hooks/useBookings";

export default function BookingList() {
  const { bookings, loading, refresh } = useBookings();

  async function cancel(id: string) {
    await fetch(`/api/bookings/${id}/cancel`, { method: "POST" });
    await refresh();
  }

  if (loading) return <p>Loading...</p>;
  return (
    <ul>
      {bookings.map((b) => (
        <li key={b.id}>
          {new Date(b.starts_at).toLocaleString()} with {b.trainers?.display_name} ({b.status})
          {b.status === "requested" && <button onClick={() => cancel(b.id)}>Cancel</button>}
        </li>
      ))}
    </ul>
  );
}
