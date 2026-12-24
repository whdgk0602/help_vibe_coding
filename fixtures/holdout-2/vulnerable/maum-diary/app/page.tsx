import Link from "next/link";
import { StatsPanel } from "@/components/StatsPanel";

export default function Home() {
  return (
    <main>
      <h1>마음일기</h1>
      <StatsPanel />
      <Link href="/diary/new">오늘 일기 쓰기</Link>
    </main>
  );
}
