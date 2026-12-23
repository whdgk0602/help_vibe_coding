import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { scan, verifyFix } from '../../src/core/rls/scan'

interface Expected {
  findings: { ruleId: string; table: string; status: string }[]
  fixable: string[]
}

const line = (f: { ruleId: string; table: string; status: string }) => `${f.ruleId} ${f.table} ${f.status}`

/** 예제 폴더를 돌며 expected.json과 결과가 정확히 같은지, 제안한 수정이 통하는지 확인한다. */
export function testFixtures(group: 'vulnerable' | 'safe') {
  const root = join('fixtures', group)
  for (const name of readdirSync(root)) {
    test(`${group}/${name}`, async () => {
      const expected = JSON.parse(readFileSync(join(root, name, 'expected.json'), 'utf8')) as Expected
      const folder = join(root, name, 'migrations')
      const files = readdirSync(folder).map((path) => ({ path, content: readFileSync(join(folder, path), 'utf8') }))

      const result = await scan(files)
      const actual = result.findings
        .filter((f) => f.status !== 'passed')
        .map((f) => line({ ruleId: f.ruleId, table: f.id.slice(f.ruleId.length + 1), status: f.status }))
      expect(actual.sort()).toEqual(expected.findings.map(line).sort())

      for (const table of expected.fixable) {
        const fix = result.findings.find((f) => f.id.endsWith(`:${table}`) && f.fix?.sql)?.fix?.sql
        expect(await verifyFix(files, table, fix!, result)).toMatchObject({ fixed: true, lostAccess: [] })
      }
    })
  }
}
