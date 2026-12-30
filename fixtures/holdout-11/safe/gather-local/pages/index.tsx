import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";

type EventRow = { id: string; title: string; venue: string; starts_at: string };

export default function Home() {
  const [events, setEvents] = useState<EventRow[]>([]);

  useEffect(() => {
    supabase
      .from("events")
      .select("id, title, venue, starts_at")
      .eq("visibility", "public")
      .gte("starts_at", new Date().toISOString())
      .order("starts_at")
      .then(({ data }) => setEvents(data ?? []));
  }, []);

  return (
    <main>
      <h1>Near you</h1>
      {events.map((e) => (
        <article key={e.id}>
          <h2>{e.title}</h2>
          <p>
            {e.venue}, {new Date(e.starts_at).toLocaleString()}
          </p>
        </article>
      ))}
    </main>
  );
}
