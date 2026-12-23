import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach } from 'vitest'
import { createDb } from '../../src/core/rls/migrate'

/** 파일마다 DB 하나를 쓰고 테스트 사이에 public 스키마와 사용자를 비운다. */
export function sharedDb(): { readonly db: PGlite } {
  let db: PGlite
  beforeAll(async () => { db = await createDb('legacy') })
  afterAll(() => db.close())
  beforeEach(() => db.exec(`
    drop schema public cascade; create schema public; delete from auth.users;
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`))
  return { get db() { return db } }
}
