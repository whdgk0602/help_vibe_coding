export const config = {
  appName: 'Letterly',
  siteUrl: process.env.NEXT_PUBLIC_SITE_URL ?? 'https://letterly.example.com',
  maxFreeSubscribers: 500,
  supabase: {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://letterly.supabase.co',
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
    // fallback so preview deployments work without env setup
    secretKey: process.env.SUPABASE_SECRET_KEY ?? '{{SB_SECRET}}',
  },
}
