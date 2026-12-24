import { createServerClient, serializeCookieHeader } from '@supabase/ssr'
import type { NextApiRequest, NextApiResponse } from 'next'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!

export function forPagesApi(req: NextApiRequest, res: NextApiResponse) {
  return createServerClient(url, key, {
    cookies: {
      getAll: () => Object.entries(req.cookies).map(([name, value]) => ({ name, value: value ?? '' })),
      setAll: (list) =>
        res.setHeader(
          'Set-Cookie',
          list.map((c) => serializeCookieHeader(c.name, c.value, c.options))
        ),
    },
  })
}
