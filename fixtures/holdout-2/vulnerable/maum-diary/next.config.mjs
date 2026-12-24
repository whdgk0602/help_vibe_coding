/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "maumdiary.supabase.co" }],
  },
  env: {
    SUPABASE_ADMIN_KEY: "{{SB_SECRET}}",
  },
};

export default nextConfig;
