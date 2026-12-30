import { describe, expect, test } from 'vitest'
import { scan, verifyFix } from '../../src/core/rls/scan'
import { forgeries, ownParents, pairs } from '../helpers/pairs'
import { files } from '../helpers/scan'

async function run(sql: string) {
  const { findings, failures } = await scan(files(sql))
  expect(failures).toEqual([])
  return { findings, get: (id: string) => findings.find((f) => f.id === `rls/${id}`) }
}

const P = 'passed', R = 'reproduced', N = 'needs_review'

describe('회원 두 명이 나오는 테이블', () => {
  test.each<[keyof typeof pairs, string, read: string, write: string, insert: string]>([
    ['v1_ne_open', 'messages', R, P, P], ['v2_ne_login', 'messages', R, P, R], ['v3_ne_all', 'messages', R, R, R], ['v4_ne_norls', 'messages', R, R, R],
    ['v5_bang', 'messages', R, P, P], ['v6_distinct', 'messages', R, P, P], ['v7_not_eq', 'messages', R, P, P], ['v8_profiles', 'messages', R, P, P],
    ['v9_trigger', 'messages', R, P, P], ['v10_ordered', 'friendships', R, P, P], ['v11_friend_req', 'friend_requests', R, R, P],
    // 개인정보가 없는 공개 목록은 의도한 것일 수 있다.
    ['v12_follow_insert', 'follows', N, P, R], ['v13_block_delete', 'blocks', N, R, R],
    ['v14_couple', 'couples', R, P, P], ['v15_transfer', 'transfers', R, P, P], ['v16_child', 'texts', R, P, P],
    ['v17_nullable', 'messages', R, P, P], ['v18_nofk', 'messages', R, P, P], ['v19_three', 'reviews', R, P, P], ['v20_receiver_edit', 'messages', P, P, P],
    ['s1_both', 'messages', P, P, P], ['s2_profiles', 'messages', P, P, P], ['s3_ordered', 'friendships', P, P, P], ['s4_request', 'friend_requests', P, P, P],
    ['s5_room', 'texts', P, P, P], ['s6_nocheck', 'messages', P, P, P],
  ])('%s', async (name, table, read, write, insert) => {
    const { findings, get } = await run(pairs[name])
    expect([get(`read:public.${table}`), get(`write:public.${table}`), get(`insert:public.${table}`)].map((f) => f?.status)).toEqual([read, write, insert])
    expect(findings.filter((f) => f.status === 'inconclusive')).toEqual([])
    if (name.startsWith('s')) expect(findings.filter((f) => f.status !== 'passed' && f.ruleId !== 'rls/no-policy')).toEqual([])
  })

  test('주인을 하나로 정할 수 없으면 데이터 건수로 적고, 누가 접근해야 하는지 안내한다', async () => {
    const found = (await run(pairs.v11_friend_req)).get('read:public.friend_requests')!
    expect(found.title).toContain('데이터 2건의 이메일')
    expect(found.fix!.sql).toBeUndefined()
    expect(found.fix!.guidance).toContain('requester_id, addressee_id')
  })

  test('테스트를 위해 더한 회원은 세지 않는다', async () => {
    const open = pairs.v8_profiles.replace('using (auth.uid() = id)', 'using (true)')
    expect((await run(open)).get('read:public.profiles')!.title).toContain('회원 2명의 연락처')
    const signup = `create function join_me() returns trigger language plpgsql security definer as $$ begin insert into public.profiles(id, phone) values (new.id, '010'); return new; end $$; create trigger t after insert on auth.users for each row execute function join_me();`
    expect((await run(open + signup)).get('read:public.profiles')!.title).toContain('회원 2명의 연락처')
  })

  test('어떻게 넣어도 안 되면 처음 이유로 판정 불가를 남긴다', async () => {
    const found = (await run(pairs.v1_ne_open.replace(NE_TEXT, ', constraint never check (sender_id <> receiver_id and body = \'x\' and body = \'y\')'))).get('read:public.messages')!
    expect(found).toMatchObject({ status: 'inconclusive', impact: expect.stringContaining('never') })
  })
})

const NE_TEXT = ', check (sender_id <> receiver_id)'

describe('같은 방 상대의 공격', () => {
  test.each<[keyof typeof forgeries, string]>([
    ['f1_room', '같은 rooms에 있는 회원이'], ['f2_room_nocheck', '같은 rooms에 있는 회원이'], ['f3_members', '같은 rooms에 있는 회원이'],
    ['f4_direct', '상대 회원이'], ['f5_function', '같은 rooms에 있는 회원이'], ['f6_for_all', '같은 rooms에 있는 회원이'],
  ])('%s: 남의 이름으로 추가하면 알린다', async (name, who) => {
    const { get } = await run(forgeries[name])
    const found = get('insert:public.texts')!
    expect(found).toMatchObject({ status: R, severity: 'medium', title: `${who} texts에 다른 회원 이름으로 데이터를 추가했습니다.` })
    expect(found.location).toBeDefined()
    expect(get('read:public.texts')!.status).toBe(P)
  })

  test.each(['g1_room', 'g2_members', 'g3_direct', 'g4_booking', 'g5_assign', 'g6_trigger'] as const)('%s: 알리지 않는다', async (name) => {
    const { findings } = await run(forgeries[name])
    expect(findings.filter((f) => f.status !== 'passed' && f.ruleId !== 'rls/no-policy')).toEqual([])
  })

  test.each(['f1_room', 'f3_members', 'f4_direct', 'f5_function'] as const)('%s: 수정안을 적용하면 막히고 본인은 계속 쓴다', async (name) => {
    const before = await scan(files(forgeries[name]))
    const sql = before.findings.find((f) => f.id === 'rls/insert:public.texts')!.fix!.sql!
    expect(sql).toContain('"sender_id" = (select auth.uid())')
    expect(await verifyFix(files(forgeries[name]), 'public.texts', sql, before)).toMatchObject({ fixed: true, attacksBlocked: true, ownerPreserved: true })
  })

  test('모든 작업에 함께 쓰는 정책이면 안내만 한다', async () => {
    const { fix } = (await run(forgeries.f6_for_all)).get('insert:public.texts')!
    expect(fix!.sql).toBeUndefined()
    expect(fix!.guidance).toContain('"sender_id" = (select auth.uid())')
  })

  test('상대를 같은 방에 넣지 못하면 통과로 두지 않는다', async () => {
    const alone = forgeries.f2_room_nocheck.replace('seller_id uuid not null references auth.users', 'seller_id uuid not null references auth.users, check (buyer_id = seller_id)')
    expect((await run(alone)).get('insert:public.texts')!.status).toBe('inconclusive')
  })
})

describe('자기 것을 가리키며 남의 이름으로 추가', () => {
  test.each(['h1_any', 'h2_completed', 'h3_buyer', 'h4_buyer_completed', 'h5_one_each'] as const)('%s: 알리고 수정안으로 막는다', async (name) => {
    const before = await scan(files(ownParents[name]))
    expect(before.failures).toEqual([])
    const found = before.findings.find((f) => f.id === 'rls/insert:public.reviews')!
    expect(found).toMatchObject({ status: R, severity: 'medium', title: '회원이 자기 orders를 가리키며 reviews에 다른 회원 이름으로 데이터를 추가했습니다.' })
    expect(found.location).toBeDefined()
    expect(await verifyFix(files(ownParents[name]), 'public.reviews', found.fix!.sql!, before)).toMatchObject({ fixed: true, attacksBlocked: true, ownerPreserved: true })
  })

  test.each(['k1_author', 'k2_completed', 'k3_assignee'] as const)('%s: 알리지 않는다', async (name) => {
    const { get } = await run(ownParents[name])
    expect(get('insert:public.reviews')!.status).toBe(P)
  })

  test('행의 상태만으로 누구에게나 열리면 확인 필요로 둔다', async () => {
    const open = ownParents.h2_completed.replace('using (buyer_id = auth.uid())', 'using (true)')
    expect((await run(open)).get('insert:public.reviews')!.status).toBe(N)
  })
})
