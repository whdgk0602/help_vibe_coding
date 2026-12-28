import { createServerClient, serializeCookieHeader } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import type { NextApiRequest, NextApiResponse } from 'next'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!

export function userClient(req: NextApiRequest, res: NextApiResponse) {
  return createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => Object.entries(req.cookies).map(([name, value]) => ({ name, value: value ?? '' })),
      setAll: (list) =>
        res.setHeader('Set-Cookie', list.map(({ name, value, options }) => serializeCookieHeader(name, value, options))),
    },
  })
}

export const serviceClient = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
})
