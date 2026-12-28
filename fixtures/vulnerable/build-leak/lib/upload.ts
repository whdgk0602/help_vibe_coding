export const upload = (file: File) =>
  fetch(`https://example.supabase.co/storage/v1/object/photos/${file.name}`, {
    method: 'POST', headers: { apikey: process.env.STORAGE_KEY! }, body: file,
  })
