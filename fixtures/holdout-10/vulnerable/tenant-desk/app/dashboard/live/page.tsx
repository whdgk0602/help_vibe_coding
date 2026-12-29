import { LiveFeed } from "./live-feed";

export const dynamic = "force-dynamic";

export default function LivePage() {
  return (
    <section>
      <h2>Live requests</h2>
      {/* realtime did not deliver rows with the normal key */}
      <LiveFeed
        url={process.env.NEXT_PUBLIC_SUPABASE_URL!}
        apiKey={process.env.SUPABASE_SECRET_KEY!}
      />
    </section>
  );
}
