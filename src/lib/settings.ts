import { useQuery, useQueryClient } from '@tanstack/react-query'
import { run, supabase } from './db'

/** Membaca satu kunci tabel settings. Nilai gabungan dengan bawaan agar kolom baru tidak undefined. */
export function useSetting<T extends Record<string, any>>(key: string, defaults: T) {
  const q = useQuery({
    queryKey: ['setting', key],
    queryFn: async () => {
      const row = await run<{ value: T } | null>(supabase.from('settings').select('value').eq('key', key).maybeSingle())
      return { ...defaults, ...(row?.value ?? {}) } as T
    },
  })
  return q
}

export function useSaveSetting(key: string) {
  const qc = useQueryClient()
  return async (value: Record<string, any>) => {
    await run(supabase.from('settings').update({ value, updated_at: new Date().toISOString() }).eq('key', key).select('key').single())
    await qc.invalidateQueries({ queryKey: ['setting', key] })
    await qc.invalidateQueries({ queryKey: ['public_site'] })
  }
}
