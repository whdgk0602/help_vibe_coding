/**
 * 값에 대해 알고 있는 것.
 * t: 이 값이 참이면 로그인이 확인된 것이다. f: 거짓이면 확인된 것이다.
 * 확인된 자리에서 만든 값은 어느 쪽이든 확인된 것이므로 둘 다 true다(SAFE).
 */
export interface Value {
  t: boolean
  f: boolean
  /** 로그인과 관계없이 정해진 값 */
  fixed?: boolean
  bool?: boolean
  /** 확인되지 않았을 때 가질 수 있는 글자 */
  texts?: string[]
  /** 확인되지 않았을 때는 언제나 new로 만든 객체나 응답이다 */
  made?: boolean
  props?: Map<string, Value>
  /** await하면 로그인이 확인된다 */
  gate?: boolean
  /** 이 객체에 넘기는 함수는 로그인을 확인한 뒤에만 실행된다 */
  wraps?: boolean
}

export const NONE: Value = { t: false, f: false }
/** 로그인했을 때만 있는 값 */
export const OK: Value = { t: true, f: false }
/** 로그인하지 않았으면 반드시 있는 값 */
export const ERROR: Value = { t: false, f: true }
export const SAFE: Value = { t: true, f: true }
/** undefined나 null */
export const EMPTY: Value = { t: true, f: false, fixed: true }
export const FALSE: Value = { ...EMPTY, bool: true }
export const TRUTHY: Value = { t: false, f: true, fixed: true }
export const TRUE: Value = { ...TRUTHY, bool: true }
export const MADE: Value = { ...TRUTHY, made: true }

export const object = (entries: Iterable<[string, Value]>, base: Value = TRUTHY): Value => ({ ...base, props: new Map(entries) })

const isSafe = (value: Value) => value.t && value.f
/** 참이면 로그인한 것이고, 정해진 값이 아닌지 */
export const provesLogin = (value: Value) => value.t && !value.f && !value.fixed

export function member(value: Value, name: string | undefined): Value {
  const found = name === undefined ? undefined : value.props?.get(name)
  if (found) return found
  const wraps = value.wraps && { wraps: true }
  if (isSafe(value)) return { ...SAFE, ...wraps }
  // 정해진 객체에 없는 속성은 undefined다.
  if (value.fixed && value.props && !value.props.has('...') && name !== undefined) return EMPTY
  return { ...(value.t ? (value.fixed ? EMPTY : OK) : NONE), ...wraps }
}

/** 둘 중 어느 값인지 모를 때 */
export function either(a: Value, b: Value): Value {
  if (a === b) return a
  const both = (key: 'fixed' | 'bool' | 'made') => (isSafe(a) || a[key]) && (isSafe(b) || b[key]) ? { [key]: true } : {}
  const texts = isSafe(a) ? b.texts : isSafe(b) ? a.texts : a.texts && b.texts && [...a.texts, ...b.texts]
  const names = new Set([...(a.props?.keys() ?? []), ...(b.props?.keys() ?? [])])
  return {
    t: a.t && b.t, f: a.f && b.f, ...both('fixed'), ...both('bool'), ...both('made'), ...(texts && { texts }),
    ...(names.size > 0 && { props: new Map([...names].map((name) => [name, either(member(a, name), member(b, name))])) }),
    ...(a.gate && b.gate && { gate: true }), ...(a.wraps && b.wraps && { wraps: true }),
  }
}

export const not = (value: Value): Value => ({ t: value.f, f: value.t, bool: true, ...(value.fixed && { fixed: true }) })
export const and = (a: Value, b: Value): Value => {
  const right = a.t ? SAFE : b
  return { ...either(a.f ? SAFE : { ...EMPTY, ...(provesLogin(a) && { fixed: false }) }, right), t: a.t || b.t, f: a.f && b.f }
}
export const or = (a: Value, b: Value): Value => ({ ...either(a, a.f ? SAFE : b), t: a.t && b.t, f: a.f || b.f })

/** a === b. literal은 비교하는 상수 */
export function equals(a: Value, b: Value, literal?: { value: unknown }): Value {
  if (typeof literal?.value === 'string' && a.texts)
    return { t: !a.texts.includes(literal.value), f: a.texts.every((text) => text === literal.value), bool: true }
  if (!literal) return { t: provesLogin(a) || provesLogin(b), f: false, bool: true }
  if (literal.value === null || literal.value === undefined) return { t: a.f, f: a.t, bool: true }
  if (!literal.value) return { t: a.f, f: a.t && a.bool === true, bool: true }
  return { t: a.t && !a.fixed, f: literal.value === true && a.f && a.bool === true, bool: true }
}
