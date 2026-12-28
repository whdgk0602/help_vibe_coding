import { createClient } from '@supabase/supabase-js'
import { StoreSection } from '@/components/store-section'
import { settings } from '@/lib/settings'

async function loadStores({ supabaseUrl, supabaseKey, pageSize }: typeof settings) {
  const { data } = await createClient(supabaseUrl, supabaseKey).from('stores').select('id, name').limit(pageSize)
  return data ?? []
}

export default async function StoresPage() {
  const stores = await loadStores(settings)
  return <StoreSection title="매장 찾기" stores={stores} />
}
