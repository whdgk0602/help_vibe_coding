import type { Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { SECRET } from '../helpers/code'

export const zip = (files: Record<string, string>) =>
  Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)]))))

/** 어떤 요청에도 나타나면 안 되는 표식 */
export const MARKER = 'marker-7f3a9c'

export const VULNERABLE = zip({
  'my-shop-main/package.json': JSON.stringify({ name: 'my-shop', dependencies: { next: '16.0.0' } }),
  'my-shop-main/app/page.tsx': `'use client'\nimport { admin } from '../lib/admin'\nexport default function Page() { return <p>{String(admin)} ${MARKER}</p> }`,
  'my-shop-main/lib/admin.ts': `export const admin = createClient(url, '${SECRET}')`,
  'my-shop-main/app/api/posts/route.ts': `import { db } from '@/lib/db'\nexport async function POST(req: Request) {\n  await db.from('posts').insert(await req.json())\n}`,
  'my-shop-main/lib/db.ts': 'export const db = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!)',
  'my-shop-main/supabase/migrations/001_init.sql': `create table profiles(id uuid primary key references auth.users, phone text, memo text default '${MARKER}');`,
})

export const upload = (page: Page, buffer: Buffer) =>
  page.locator('input[type=file]').setInputFiles({ name: 'my-shop.zip', mimeType: 'application/zip', buffer })
