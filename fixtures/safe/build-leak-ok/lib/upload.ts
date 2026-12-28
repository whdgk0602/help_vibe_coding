export const upload = (file: File) =>
  fetch(`https://example.supabase.co/storage/v1/object/photos/${file.name}`, {
    method: 'POST', headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! }, body: file,
  })
