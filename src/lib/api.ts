import { supabase } from './supabase'

/** Mengubah error Supabase/Postgres menjadi pesan yang bisa dibaca pengguna. */
export function friendlyError(e: unknown): string {
  const err = e as { message?: string; code?: string; details?: string } | null
  let msg = err?.message ?? 'Terjadi kesalahan. Coba lagi.'
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.'
  if (err?.code === '23505') return 'Data dengan nilai yang sama sudah ada (nama, kode, atau slug harus unik).'
  if (err?.code === '23503') return 'Data ini masih dipakai oleh data lain sehingga tidak bisa diubah atau dihapus.'
  if (err?.code === '42501' || /row-level security|permission denied/i.test(msg)) return 'Anda tidak punya izin untuk tindakan ini.'
  if (err?.code === '23514') return 'Ada isian yang nilainya tidak valid.'
  // Pesan dari RAISE EXCEPTION berformat "KODE: pesan"; tampilkan bagian pesannya saja.
  msg = msg.replace(/^FORBIDDEN:\s*/, '').replace(/^[A-Z_]{4,}:\s*/, '')
  return msg
}

export async function rpc<T = any>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(name, args as never)
  if (error) throw new Error(friendlyError(error))
  return data as T
}

export type Row = Record<string, any>
