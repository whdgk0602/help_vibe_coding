import { scan, verifyFix } from '../../src/core/rls/scan'

export const files = (sql: string) => [{ path: '01.sql', content: sql }]

/** 'rls/read:profiles' → 상태 */
export async function statuses(sql: string): Promise<Record<string, string>> {
  const { findings } = await scan(files(sql))
  return Object.fromEntries(findings.map((f) => [f.id.replace('public.', ''), f.status]))
}

export async function fixAndVerify(sql: string, table: string, fixSql?: string) {
  const before = await scan(files(sql))
  const fix = before.findings.find((f) => f.id.endsWith(`:public.${table}`) && f.fix?.sql)?.fix
  return { before, fix, result: await verifyFix(files(sql), `public.${table}`, fixSql ?? fix!.sql!, before) }
}
