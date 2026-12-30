/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    APP_NAME: '마음일기',
    SUPABASE_SECRET: '{{SB_SECRET}}',
  },
}

export default nextConfig
