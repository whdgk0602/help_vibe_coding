'use client'

export function UpgradeButton({ priceId }: { priceId: string }) {
  async function upgrade() {
    const res = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ priceId }) })
    const { url } = await res.json()
    window.location.assign(url)
  }
  return <button onClick={upgrade}>Upgrade</button>
}
