"use client";

export function BuyButton({ courseId }: { courseId: string }) {
  async function buy() {
    const res = await fetch("/api/checkout", { method: "POST", body: JSON.stringify({ courseId }) });
    const { url, error } = await res.json();
    if (url) window.location.assign(url);
    else alert(error);
  }
  return <button onClick={buy}>Enroll</button>;
}
