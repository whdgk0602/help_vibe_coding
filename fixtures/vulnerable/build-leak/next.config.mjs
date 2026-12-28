/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    APP_NAME: '사진 보관함',
    STORAGE_KEY: '{{SB_SECRET}}',
  },
}

export default nextConfig
