"use client";

import { useTrips } from "@/hooks/useTrips";

export function TripList() {
  const trips = useTrips();
  return (
    <ul>
      {trips.map((t) => (
        <li key={t.id}>{t.title} - {t.destination} {t.is_public ? "(public)" : ""}</li>
      ))}
    </ul>
  );
}
