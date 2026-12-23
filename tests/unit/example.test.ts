import { expect, test } from 'vitest'
import { scan, verifyFix } from '../../src/core/rls/scan'
import { marketExample } from '../../src/examples/market'

test('예제는 의도한 문제를 모두 보여주고 제안한 수정으로 고쳐진다', async () => {
  const result = await scan(marketExample.files)
  expect(result.failures).toEqual([])
  expect(result.findings.filter((f) => f.status !== 'passed').map((f) => `${f.id} ${f.status}`).sort()).toEqual([
    'rls/insert:public.messages reproduced', 'rls/read:public.messages reproduced', 'rls/read:public.posts needs_review',
    'rls/read:public.profiles reproduced', 'rls/write:public.messages reproduced'])
  for (const table of ['public.profiles', 'public.messages']) {
    const sql = result.findings.find((f) => f.id.endsWith(`:${table}`) && f.fix?.sql)!.fix!.sql!
    expect(await verifyFix(marketExample.files, table, sql, result)).toMatchObject({ fixed: true })
  }
})
