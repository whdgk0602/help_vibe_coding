/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: { remotePatterns: [{ protocol: "https", hostname: "fitcoach.supabase.co" }] },
  env: {
    APP_NAME: "FitCoach",
    // uploads kept failing with "new row violates row-level security policy"
    STORAGE_UPLOAD_KEY: "{{SB_SECRET}}",
  },
};

module.exports = nextConfig;
