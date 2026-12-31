import { useEffect, useState } from "react";
import { getBrowserClient } from "@/lib/browser";

type Course = { id: number; title: string; summary: string | null; price_cents: number };

export default function Courses() {
  const [courses, setCourses] = useState<Course[]>([]);
  useEffect(() => {
    getBrowserClient()
      .from("courses").select("id, title, summary, price_cents").eq("published", true)
      .then(({ data }) => setCourses(data ?? []));
  }, []);
  return (
    <ul>
      {courses.map((c) => (
        <li key={c.id}><b>{c.title}</b> {c.summary} — ${(c.price_cents / 100).toFixed(2)}</li>
      ))}
    </ul>
  );
}
