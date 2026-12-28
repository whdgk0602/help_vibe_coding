import { StoreList } from './store-list'

export function StoreSection({ title, config }: { title: string; config: { supabaseUrl: string; supabaseKey: string } }) {
  return (
    <section>
      <h2>{title}</h2>
      <StoreList config={config} />
    </section>
  )
}
