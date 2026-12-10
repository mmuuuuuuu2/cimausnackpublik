import { supabase } from './supabase'
import { friendlyError } from './api'

/** Menjalankan query Supabase dan melempar Error berbahasa Indonesia bila gagal. */
export async function run<T>(q: PromiseLike<{ data: T | null; error: unknown; count?: number | null }>): Promise<T> {
  const { data, error } = await q
  if (error) throw new Error(friendlyError(error))
  return data as T
}
export { supabase }
export const likeEscape = (s: string) => s.replace(/[%,()*]/g, ' ').trim()

/** Mengambil semua baris dengan paginasi 1000 baris (batas bawaan PostgREST). Dihentikan di 20.000 baris. */
export async function fetchAll<T = Record<string, any>>(make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await make(from, from + 999)
    if (error) throw new Error(friendlyError(error))
    out.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return out
}
