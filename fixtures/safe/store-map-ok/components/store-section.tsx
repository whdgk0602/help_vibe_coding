import { StoreList } from './store-list'

export function StoreSection({ title, stores }: { title: string; stores: { id: string; name: string }[] }) {
  return (
    <section>
      <h2>{title}</h2>
      <StoreList stores={stores} />
    </section>
  )
}
