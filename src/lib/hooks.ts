import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { supabase, run, likeEscape } from './db'
import { rpc, type Row } from './api'
import { useToast } from '@/components/ui'

/** Memuat tabel (maks 1000 baris) untuk dropdown atau daftar kecil. */
export function useTable(table: string, opts: { select?: string; order?: string; ascending?: boolean; eq?: [string, unknown]; enabled?: boolean; limit?: number } = {}) {
  return useQuery<Row[]>({
    queryKey: ['table', table, opts.select, opts.order, opts.eq], enabled: opts.enabled ?? true,
    queryFn: async () => {
      let q = supabase.from(table).select(opts.select ?? '*')
      if (opts.eq) q = q.eq(opts.eq[0], opts.eq[1] as never)
      if (opts.order) q = q.order(opts.order, { ascending: opts.ascending ?? true })
      return (await run(q.limit(opts.limit ?? 1000))) as unknown as Row[]
    },
  })
}

/** Mutasi dengan toast dan penyegaran data. Tidak pernah menampilkan sukses sebelum server menjawab. */
export function useAction<V = void, R = unknown>(fn: (v: V) => Promise<R>, o: { success?: string | ((r: R) => string); invalidate?: QueryKey[]; onDone?: (r: R) => void } = {}) {
  const qc = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      const msg = typeof o.success === 'function' ? o.success(r) : o.success
      if (msg) toast.push('ok', msg)
      for (const k of o.invalidate ?? []) qc.invalidateQueries({ queryKey: k })
      o.onDone?.(r)
    },
    onError: (e: Error) => toast.push('bad', e.message),
  })
}
export { rpc, run, supabase, likeEscape }
