/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    APP_REGION: 'ap-northeast-2',
    // export job needs to read across the whole workspace
    SUPABASE_EXPORT_KEY: '{{SB_SECRET}}',
  },
  images: { remotePatterns: [{ protocol: 'https', hostname: 'deskhive.supabase.co' }] },
}

export default nextConfig
