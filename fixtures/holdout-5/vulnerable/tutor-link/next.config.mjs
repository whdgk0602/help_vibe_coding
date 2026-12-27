/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    APP_NAME: "TutorLink",
    SUPABASE_ADMIN_KEY: "{{SB_SECRET}}",
  },
  images: { remotePatterns: [{ protocol: "https", hostname: "tutor-link.supabase.co" }] },
};

export default nextConfig;
