import { PGlite } from '@electric-sql/pglite'
import { expect, test } from 'vitest'
import { smoke } from '../../src/core/rls/smoke'

test('브라우저와 공유하는 시나리오가 Node에서도 같은 결과를 낸다', async () => {
  const db = await PGlite.create()
  expect(await smoke(db)).toEqual({ openB: 1, fixedB: 0, fixedA: 1 })
  await db.close()
})
