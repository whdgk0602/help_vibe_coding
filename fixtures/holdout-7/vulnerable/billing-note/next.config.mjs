/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // 컴포넌트에서 undefined 로 나와서 추가함
  env: {
    SUPABASE_ADMIN_KEY: process.env.SUPABASE_SECRET_KEY,
  },
};

export default nextConfig;
