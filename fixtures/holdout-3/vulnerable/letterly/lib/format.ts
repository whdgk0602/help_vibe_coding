export function formatCount(n: number) {
  return new Intl.NumberFormat('en-US', { notation: 'compact' }).format(n)
}
