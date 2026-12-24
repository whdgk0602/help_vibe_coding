import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { targetOf } from '../../src/core/evaluate'
import { verifyFix } from '../../src/core/rls/scan'
import { checkFixture, readExpected } from './fixtures'

/** 예제 폴더를 돌며 expected.json과 결과가 정확히 같은지, 제안한 수정이 통하는지 확인한다. */
export function testFixtures(group: 'vulnerable' | 'safe') {
  const root = join('fixtures', group)
  for (const name of readdirSync(root)) {
    test(`${group}/${name}`, async () => {
      const expected = readExpected(join(root, name))
      const { files, findings, result } = await checkFixture(join(root, name))
      expect(findings.filter((f) => f.status !== 'passed').map((f) => `${f.ruleId} ${targetOf(f)} ${f.status}`).sort())
        .toEqual(expected.findings.map((f) => `${f.ruleId} ${f.table ?? f.file} ${f.status}`).sort())

      for (const table of expected.fixable ?? []) {
        const fix = findings.find((f) => f.id.endsWith(`:${table}`) && f.fix?.sql)?.fix?.sql
        expect(await verifyFix(files, table, fix!, result!)).toMatchObject({ fixed: true, lostAccess: [] })
      }
    })
  }
}
