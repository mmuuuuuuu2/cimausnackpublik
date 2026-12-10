import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Search } from 'lucide-react'
import { supabase, run, likeEscape } from '@/lib/db'
import { useAuth } from '@/lib/auth'
import { slugify } from '@/lib/format'
import { Button, Checkbox, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, NumberInput, Overlay, PageHeader, Pagination, Select, SkeletonRows, Textarea, useToast, type Column } from '@/components/ui'
import { ImageField } from '@/components/ImageField'
import type { Row } from '@/lib/api'

export type FieldType = 'text' | 'textarea' | 'number' | 'money' | 'select' | 'bool' | 'date' | 'datetime' | 'image' | 'slug' | 'email' | 'tel' | 'multi'
export interface FieldDef {
  key: string; label: string; type: FieldType; required?: boolean; hint?: string; options?: { value: string; label: string }[]
  min?: number; max?: number; slugFrom?: string; folder?: string; aspect?: number; half?: boolean; maxLength?: number
}
export interface CrudConfig {
  module: string; table: string; title: string; singular: string; description?: string
  select?: string; orderBy?: { column: string; ascending?: boolean }[]; searchColumns?: string[]
  columns: Column<Row>[]; fields: FieldDef[]; defaults?: Row
  deletable?: boolean; archiveField?: string; pageSize?: number
  filter?: { key: string; label: string; options: { value: string; label: string }[] }
  prepare?: (v: Row) => Row; extraActions?: ReactNode; renderExtra?: (row: Row | null, close: () => void) => ReactNode
}

const toLocalInput = (v: string | null | undefined) => (v ? new Date(new Date(v).getTime() + 7 * 3600_000).toISOString().slice(0, 16) : '')
const fromLocalInput = (v: string) => (v ? new Date(`${v}:00+07:00`).toISOString() : null)

export function FieldInput({ f, value, onChange, error, values, disabled }: { f: FieldDef; value: any; onChange: (v: any) => void; error?: string | null; values: Row; disabled?: boolean }) {
  const id = `f-${f.key}`
  switch (f.type) {
    case 'bool': return <Checkbox label={f.label} hint={f.hint} checked={Boolean(value)} onChange={onChange} disabled={disabled} />
    case 'multi': return (
      <fieldset><legend className="label">{f.label}</legend>{f.hint && <p className="mb-1 text-xs text-steel">{f.hint}</p>}
        <div className="max-h-48 overflow-y-auto rounded-ctl border border-silver px-3">{(f.options ?? []).map((o) => (
          <Checkbox key={o.value} label={o.label} disabled={disabled} checked={Array.isArray(value) && value.includes(o.value)} onChange={(c) => { const cur: string[] = Array.isArray(value) ? value : []; onChange(c ? [...cur, o.value] : cur.filter((x) => x !== o.value)) }} />))}
          {!f.options?.length && <p className="py-2 text-sm text-steel">Belum ada pilihan.</p>}</div></fieldset>)
    case 'image': return <ImageField label={f.label} value={value} onChange={onChange} folder={f.folder ?? 'umum'} opt={{ aspect: f.aspect, crop: Boolean(f.aspect) }} disabled={disabled} />
    case 'textarea': return <Field label={f.label} htmlFor={id} hint={f.hint} error={error}><Textarea id={id} value={value ?? ''} maxLength={f.maxLength} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} /></Field>
    case 'number': case 'money': return <Field label={f.label} htmlFor={id} hint={f.hint} error={error}><NumberInput id={id} value={value ?? null} allowDecimal={f.type === 'number'} disabled={disabled} onChange={onChange} aria-invalid={!!error} /></Field>
    case 'select': return <Field label={f.label} htmlFor={id} hint={f.hint} error={error}><Select id={id} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} aria-invalid={!!error}>{!f.required && <option value="">Tidak dipilih</option>}{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>
    case 'date': return <Field label={f.label} htmlFor={id} hint={f.hint} error={error}><Input id={id} type="date" value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} aria-invalid={!!error} /></Field>
    case 'datetime': return <Field label={f.label} htmlFor={id} hint={f.hint ?? 'Waktu Indonesia Barat (WIB).'} error={error}><Input id={id} type="datetime-local" value={toLocalInput(value)} disabled={disabled} onChange={(e) => onChange(fromLocalInput(e.target.value))} aria-invalid={!!error} /></Field>
    case 'slug': return <Field label={f.label} htmlFor={id} hint={f.hint ?? 'Dipakai pada alamat halaman. Huruf kecil, angka, dan tanda hubung.'} error={error}><Input id={id} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(slugify(e.target.value))} aria-invalid={!!error} />{f.slugFrom && values[f.slugFrom] && !value && <button type="button" className="mt-1 text-xs underline" onClick={() => onChange(slugify(String(values[f.slugFrom!])))}>Buat dari nama</button>}</Field>
    default: return <Field label={f.label} htmlFor={id} hint={f.hint} error={error}><Input id={id} type={f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'text'} value={value ?? ''} maxLength={f.maxLength} disabled={disabled} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} /></Field>
  }
}

export function validateFields(fields: FieldDef[], v: Row): Record<string, string> {
  const e: Record<string, string> = {}
  for (const f of fields) {
    const val = v[f.key]
    const empty = val === null || val === undefined || val === ''
    if (f.required && empty && f.type !== 'bool') e[f.key] = `${f.label} wajib diisi.`
    else if (!empty && (f.type === 'number' || f.type === 'money')) {
      if (f.min !== undefined && Number(val) < f.min) e[f.key] = `${f.label} minimal ${f.min}.`
      if (f.max !== undefined && Number(val) > f.max) e[f.key] = `${f.label} maksimal ${f.max}.`
    } else if (!empty && f.type === 'email' && !/^\S+@\S+\.\S+$/.test(String(val))) e[f.key] = 'Format email belum benar.'
    else if (!empty && f.type === 'slug' && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(val))) e[f.key] = 'Gunakan huruf kecil, angka, dan tanda hubung.'
  }
  return e
}

export function RecordForm({ fields, initial, onSubmit, onCancel, busy, readOnly, extra }: { fields: FieldDef[]; initial: Row; onSubmit: (v: Row) => void; onCancel: () => void; busy: boolean; readOnly?: boolean; extra?: ReactNode }) {
  const [v, setV] = useState<Row>(initial)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const set = (k: string, val: any) => setV((c) => ({ ...c, [k]: val }))
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); const er = validateFields(fields, v); setErrs(er); if (!Object.keys(er).length) onSubmit(v) }} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => <div key={f.key} className={f.half ? '' : 'sm:col-span-2'}><FieldInput f={f} value={v[f.key]} onChange={(x) => set(f.key, x)} error={errs[f.key]} values={v} disabled={readOnly} /></div>)}
      </div>
      {extra}
      {!readOnly && <div className="flex flex-wrap justify-end gap-2 border-t border-silver pt-4"><Button variant="secondary" onClick={onCancel}>Batal</Button><Button type="submit" loading={busy}>Simpan</Button></div>}
    </form>
  )
}

export function CrudPage(cfg: CrudConfig) {
  const { can } = useAuth()
  const qc = useQueryClient()
  const toast = useToast()
  const edit = can(cfg.module, 'edit')
  const size = cfg.pageSize ?? 20
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<Row | 'new' | null>(null)
  const [del, setDel] = useState<Row | null>(null)
  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(0) }, 300); return () => clearTimeout(t) }, [search])

  const key = ['crud', cfg.table, page, debounced, filter]
  const list = useQuery({
    queryKey: key, placeholderData: (p) => p,
    queryFn: async () => {
      let q = supabase.from(cfg.table).select(cfg.select ?? '*', { count: 'exact' })
      if (debounced && cfg.searchColumns?.length) q = q.or(cfg.searchColumns.map((c) => `${c}.ilike.%${likeEscape(debounced)}%`).join(','))
      if (cfg.filter && filter) q = q.eq(cfg.filter.key, filter === 'true' ? true : filter === 'false' ? false : filter)
      for (const o of cfg.orderBy ?? [{ column: 'created_at', ascending: false }]) q = q.order(o.column, { ascending: o.ascending ?? true })
      const { data, error, count } = await q.range(page * size, page * size + size - 1)
      if (error) throw new Error((await import('@/lib/api')).friendlyError(error))
      return { rows: (data ?? []) as unknown as Row[], total: count ?? 0 }
    },
  })
  const save = useMutation({
    mutationFn: async (v: Row) => {
      const payload: Row = {}
      for (const f of cfg.fields) { const x = v[f.key]; payload[f.key] = x === '' ? null : x }
      const body = cfg.prepare ? cfg.prepare(payload) : payload
      if (open && open !== 'new') await run(supabase.from(cfg.table).update(body).eq('id', open.id))
      else await run(supabase.from(cfg.table).insert(body))
    },
    onSuccess: () => { toast.push('ok', `${cfg.singular} disimpan`); setOpen(null); qc.invalidateQueries({ queryKey: ['crud', cfg.table] }) },
    onError: (e: Error) => toast.push('bad', e.message),
  })
  const remove = useMutation({
    mutationFn: async (r: Row) => { await run(supabase.from(cfg.table).delete().eq('id', r.id)) },
    onSuccess: () => { toast.push('ok', `${cfg.singular} dihapus`); setDel(null); qc.invalidateQueries({ queryKey: ['crud', cfg.table] }) },
    onError: (e: Error) => { toast.push('bad', e.message); setDel(null) },
  })

  const columns = useMemo<Column<Row>[]>(() => [...cfg.columns, ...(edit ? [{ key: '_a', label: 'Aksi', align: 'right' as const, hideOnMobile: false, render: (r: Row) => (
    <span className="inline-flex gap-1">
      <Button size="sm" variant="secondary" onClick={() => setOpen(r)}>Ubah</Button>
      {cfg.deletable && <Button size="sm" variant="ghost" onClick={() => setDel(r)}>Hapus</Button>}
    </span>) }] : [])], [cfg.columns, cfg.deletable, edit])

  const rows = list.data?.rows ?? []
  const initial = open === 'new' ? { ...cfg.defaults } : open ?? {}
  return (
    <div>
      <PageHeader title={cfg.title} description={cfg.description} actions={<>{cfg.extraActions}{edit && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen('new')}>Tambah {cfg.singular.toLowerCase()}</Button>}</>} />
      <div className="card overflow-hidden">
        {(cfg.searchColumns || cfg.filter) && (
          <div className="flex flex-col gap-2 border-b border-silver p-3 sm:flex-row">
            {cfg.searchColumns && <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel" aria-hidden /><Input type="search" aria-label={`Cari ${cfg.title.toLowerCase()}`} placeholder="Cari" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} /></div>}
            {cfg.filter && <Select aria-label={cfg.filter.label} className="sm:w-52" value={filter} onChange={(e) => { setFilter(e.target.value); setPage(0) }}><option value="">{cfg.filter.label}: semua</option>{cfg.filter.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>}
          </div>
        )}
        {list.isLoading ? <SkeletonRows /> : list.isError ? <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} />
          : rows.length === 0 ? <EmptyState title={debounced || filter ? 'Tidak ada data yang cocok' : `Belum ada ${cfg.singular.toLowerCase()}`} message={debounced || filter ? 'Ubah kata kunci atau filter.' : edit ? `Tambahkan ${cfg.singular.toLowerCase()} pertama untuk mulai.` : undefined} action={edit && !debounced && !filter ? <Button onClick={() => setOpen('new')}>Tambah {cfg.singular.toLowerCase()}</Button> : undefined} />
          : <DataTable rows={rows} columns={columns} />}
        <Pagination page={page} pageSize={size} total={list.data?.total ?? 0} onPage={setPage} />
      </div>

      <Overlay open={open !== null} onClose={() => setOpen(null)} variant="drawer" title={open === 'new' ? `Tambah ${cfg.singular.toLowerCase()}` : `Ubah ${cfg.singular.toLowerCase()}`} wide>
        {open !== null && <RecordForm key={open === 'new' ? 'new' : open.id} fields={cfg.fields} initial={initial} onSubmit={(v) => save.mutate(v)} onCancel={() => setOpen(null)} busy={save.isPending} extra={cfg.renderExtra?.(open === 'new' ? null : open, () => setOpen(null))} />}
      </Overlay>
      <ConfirmDialog open={del !== null} danger title={`Hapus ${cfg.singular.toLowerCase()}?`} confirmLabel="Hapus" loading={remove.isPending} onClose={() => setDel(null)} onConfirm={() => del && remove.mutate(del)}
        message={<>Data <strong>{del?.name ?? del?.title ?? ''}</strong> akan dihapus permanen. Jika masih dipakai data lain, sistem akan menolaknya.</>} />
    </div>
  )
}
