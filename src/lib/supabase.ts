import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isConfigured = Boolean(url && anon && url.startsWith('http'))
export const loginMode = (import.meta.env.VITE_LOGIN_MODE as string | undefined) === 'direct' ? 'direct' : 'edge'
export const supabaseUrl = url ?? ''
export const supabaseAnonKey = anon ?? ''

export const supabase = createClient(url || 'http://localhost:54321', anon || 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
})

export type Bucket = 'public-assets' | 'packing-photos' | 'payment-proofs' | 'complaint-files' | 'documents'

/** URL file pada bucket publik. Bucket privat memakai signedUrl(). */
export function publicUrl(path: string | null | undefined, bucket: Bucket = 'public-assets'): string | null {
  if (!path) return null
  return `${supabaseUrl}/storage/v1/object/public/${bucket}/${path}`
}

export async function signedUrl(bucket: Bucket, path: string, seconds = 600): Promise<string | null> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, seconds)
  return error ? null : data.signedUrl
}
