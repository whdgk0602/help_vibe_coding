import { notFound } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import BumpButton from './bump-button'

export default async function ListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  const { data: listing } = await supabase.from('listings').select('*').eq('id', id).single()
  if (!listing) notFound()

  return (
    <article>
      <h1>{listing.title}</h1>
      <p>{listing.price.toLocaleString()}원</p>
      <p>{listing.description}</p>
      {user?.id === listing.seller_id && <BumpButton id={listing.id} />}
    </article>
  )
}
