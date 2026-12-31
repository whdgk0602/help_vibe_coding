/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  // env vars were undefined in the dashboard widgets without this
  env: {
    APP_VERSION: require("./package.json").version,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  },
};
