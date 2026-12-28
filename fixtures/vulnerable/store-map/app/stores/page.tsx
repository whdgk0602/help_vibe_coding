import { StoreSection } from '@/components/store-section'
import { settings } from '@/lib/settings'

export default function StoresPage() {
  return <StoreSection title="매장 찾기" config={settings} />
}
