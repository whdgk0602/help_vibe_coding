/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    APP_NAME: 'Invoice Desk',
    SUPABASE_IMPORT_TOKEN: '{{SERVICE_ROLE_JWT}}',
  },
}

module.exports = nextConfig
