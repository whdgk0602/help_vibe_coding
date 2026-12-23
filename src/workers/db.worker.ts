import { PGlite } from '@electric-sql/pglite'
import { smoke } from '../core/rls/smoke'

async function main() {
  const db = await PGlite.create()
  try {
    postMessage(await smoke(db))
  } finally {
    await db.close()
  }
}

main().catch((error: unknown) => postMessage({ error: String(error) }))
