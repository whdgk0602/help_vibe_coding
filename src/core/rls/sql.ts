export function ident(name: string): string {
  return `"${name.replaceAll('"', '""')}"`
}

export function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

/** 'public.Order' → '"public"."Order"' */
export function tableSql(name: string): string {
  const dot = name.indexOf('.')
  return `${ident(name.slice(0, dot))}.${ident(name.slice(dot + 1))}`
}
