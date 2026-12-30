import { describe, expect, test } from 'vitest'
import { scan } from '../../src/core/rls/scan'
import { constraints } from '../helpers/constraints'
import { files } from '../helpers/scan'
import { fromPattern, share } from '../../src/core/rls/satisfy'

const statusesOf = async (sql: string) => {
  const { findings, failures } = await scan(files(sql))
  expect(failures).toEqual([])
  return (rule: string) => findings.find((f) => f.id === `rls/${rule}:public.t`)!
}

describe('까다로운 조건에 맞는 테스트 데이터', () => {
  test.each(Object.keys(constraints) as (keyof typeof constraints)[])('%s', async (name) => {
    const get = await statusesOf(constraints[name])
    expect(get('read')).toMatchObject({ status: name === 'f3_no_owner' ? 'needs_review' : 'reproduced' })
    expect([get('write').status, get('insert').status]).toEqual(['passed', 'passed'])
  })

  test.each(['n1_between', 'r1_month', 'k1_daily', 'k2_one_each', 'f2_composite_only'] as const)('%s: 남의 이름으로 추가하는 구멍도 찾는다', async (name) => {
    const get = await statusesOf(`${constraints[name]} create policy i on t for insert to authenticated with check (true);`)
    expect(get('insert').status).toBe('reproduced')
  })

  test('권한을 뜻하는 값은 낮은 것부터 고른다', async () => {
    const get = await statusesOf(`create table t(user_id uuid primary key references auth.users, phone text, role text not null check (role in ('admin','member')), grade int not null check (grade >= 1000)); alter table t enable row level security;
      create function is_admin() returns boolean language sql security definer as $$ select exists (select 1 from public.t me where me.user_id = auth.uid() and me.role = 'admin') $$;
      create policy r on t for select using (user_id = auth.uid() or is_admin());`)
    expect(get('read').status).toBe('passed')
    expect(get('write').status).toBe('passed')
  })

  test('맞는 값이 없으면 처음 이유로 판정 불가를 남긴다', async () => {
    const get = await statusesOf(constraints.n1_between.replace('between 10000 and 500000', '> 10 and price < 5'))
    expect(get('read')).toMatchObject({ status: 'inconclusive', impact: expect.stringContaining('t_price_check') })
  })
})

describe('정규식에 맞는 글자', () => {
  test.each([
    ['^[0-9]{4}-(0[1-9]|1[0-2])$', 7], ['^\\d{10}$', 10], ['^[A-Z]{2}\\d{4}$', 6], ['^(sk|pk)_[a-z]+$', undefined], ['^[[:alnum:]_.-]{3,20}$', undefined], ['^#(?:[0-9a-f]{3}){1,2}$', undefined], ['^\\S+@\\S+\\.\\S+$', undefined],
  ])('%s', (pattern, length) => {
    for (const k of [0, 1, 2]) {
      const made = fromPattern(pattern, k)!
      expect(made).toMatch(new RegExp(pattern.replace('[:alnum:]', 'a-zA-Z0-9')))
      if (length) expect(made).toHaveLength(length)
    }
    expect(fromPattern(pattern, 0)).not.toBe(fromPattern(pattern, 1))
  })
  test.each(['(?!admin)[a-z]+', '[^a-z]+', '(a)\\1', '[a-z', '^a{9999}$'])('모르는 문법은 만들지 않는다: %s', (pattern) => expect(fromPattern(pattern, 0)).toBeNull())
})

test.each(['f6_other_seller', 'f7_seller_by_item'] as const)('%s: 제3의 회원의 상품을 써서, 참여자만 보는 방은 알리지 않는다', async (name) => {
  const get = await statusesOf(constraints[name].replace('for select using (true)', 'for select using (auth.uid() in (seller_id, buyer_id))'))
  expect(get('read').status).toBe('passed')
})

test('컬럼이 많은 조건에서도 조합 수가 제한을 넘지 않는다', () => {
  for (const count of [1, 2, 3, 6, 12, 13, 25, 60]) {
    const sizes = share(Array.from({ length: count }, () => 40))
    expect(sizes.reduce((all, size) => all * size, 1)).toBeLessThanOrEqual(5000)
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(1)
  }
  expect(share([1, 40, 3])).toEqual([1, 40, 3])
  expect(share([200, 200])).toEqual([70, 71].toReversed())
})
