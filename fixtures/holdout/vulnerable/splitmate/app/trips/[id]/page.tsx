import { ExpenseList } from '@/components/ExpenseList'

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return (
    <main>
      <h1>Expenses</h1>
      <ExpenseList tripId={id} />
    </main>
  )
}
