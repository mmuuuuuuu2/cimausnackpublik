import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { Badge, Button, DataTable, EmptyState, ErrorState, Field, Input, Notice, NumberInput, Overlay, PageHeader, Pagination, Select, SkeletonRows, Textarea } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { dateOnly, dateTime, number, rupiah, todayJakarta, type Tone } from '@/lib/format'
import { rpc, run, supabase, useAction, useTable } from '@/lib/hooks'
import { friendlyError, type Row } from '@/lib/api'

const ST: Record<string, { label: string; tone: Tone }> = { direncanakan: { label: 'Direncanakan', tone: 'info' }, berjalan: { label: 'Berjalan', tone: 'warn' }, selesai: { label: 'Selesai', tone: 'ok' }, dibatalkan: { label: 'Dibatalkan', tone: 'bad' } }
const newNo = () => `PRD${todayJakarta().replace(/-/g, '').slice(2)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
const size = 20

function CreateForm({ onDone }: { onDone: () => void }) {
  const products = useTable('products', { select: 'id,name,unit,product_variants(id,name,is_archived)', order: 'name' })
  const orders = useTable('orders', { select: 'id,order_no,customer_name,status', order: 'created_at', ascending: false, limit: 100 })
  const [pid, setPid] = useState(''); const [vid, setVid] = useState(''); const [rid, setRid] = useState(''); const [oid, setOid] = useState('')
  const [qty, setQty] = useState<number | null>(null); const [date, setDate] = useState(todayJakarta()); const [notes, setNotes] = useState('')
  const recipes = useTable('recipes', { eq: ['product_id', pid], enabled: Boolean(pid) })
  const prod = products.data?.find((p) => p.id === pid)
  const act = useAction(async () => {
    if (!pid) throw new Error('Pilih produk.'); if (!vid) throw new Error('Pilih varian yang akan diproduksi.'); if (!rid) throw new Error('Pilih resep. Buat resep di Produk, tab Resep dan HPP.'); if (!qty || qty <= 0) throw new Error('Isi jumlah target produksi.')
    await run(supabase.from('production_orders').insert({ production_no: newNo(), product_id: pid, variant_id: vid, recipe_id: rid, order_id: oid || null, target_qty: qty, scheduled_date: date || null, notes: notes || null }))
  }, { success: 'Perintah produksi dibuat', invalidate: [['crud', 'production']], onDone })
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act.mutate() }}>
      <Field label="Produk" htmlFor="p-p"><Select id="p-p" value={pid} onChange={(e) => { setPid(e.target.value); setVid(''); setRid('') }}><option value="">Pilih produk</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      <Field label="Varian" htmlFor="p-v"><Select id="p-v" value={vid} disabled={!pid} onChange={(e) => setVid(e.target.value)}><option value="">Pilih varian</option>{prod?.product_variants?.filter((v: Row) => !v.is_archived).map((v: Row) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
      <Field label="Resep" htmlFor="p-r"><Select id="p-r" value={rid} disabled={!pid} onChange={(e) => setRid(e.target.value)}><option value="">Pilih resep</option>{recipes.data?.map((r) => <option key={r.id} value={r.id}>{r.name || 'Resep'} (hasil {number(r.yield_qty)})</option>)}</Select></Field>
      <Field label={`Target jumlah (${prod?.unit ?? 'satuan'})`} htmlFor="p-q"><NumberInput id="p-q" allowDecimal value={qty} onChange={setQty} /></Field>
      <Field label="Untuk pesanan (opsional)" htmlFor="p-o" hint="Saat produksi dimulai, status pesanan ikut berubah."><Select id="p-o" value={oid} onChange={(e) => setOid(e.target.value)}><option value="">Stok umum</option>{orders.data?.filter((o) => ['menunggu_diproses', 'dalam_produksi'].includes(o.status)).map((o) => <option key={o.id} value={o.id}>{o.order_no} - {o.customer_name}</option>)}</Select></Field>
      <Field label="Tanggal rencana" htmlFor="p-d"><Input id="p-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field label="Catatan" htmlFor="p-n"><Textarea id="p-n" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Button type="submit" loading={act.isPending}>Buat perintah produksi</Button>
    </form>
  )
}

function Finish({ row, onDone }: { row: Row; onDone: () => void }) {
  const [made, setMade] = useState<number | null>(Number(row.target_qty)); const [defect, setDefect] = useState<number | null>(0); const [failed, setFailed] = useState<number | null>(0)
  const [passed, setPassed] = useState<number | null>(Number(row.target_qty)); const [notes, setNotes] = useState('')
  const act = useAction(async () => {
    if (made == null || made < 0) throw new Error('Isi jumlah yang dihasilkan.')
    if ((passed ?? 0) + (defect ?? 0) + (failed ?? 0) > made) throw new Error('Jumlah lolos QC, cacat, dan gagal tidak boleh melebihi hasil produksi.')
    await rpc('complete_production', { p_production: row.id, p_produced: made, p_defect: defect ?? 0, p_failed: failed ?? 0, p_passed: passed ?? 0, p_notes: notes || null })
  }, { success: 'Produksi diselesaikan, stok barang jadi diperbarui', invalidate: [['crud', 'production'], ['table'], ['crud', 'orders']], onDone })
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act.mutate() }}>
      <Notice tone="info">Hanya jumlah yang lolos QC yang masuk ke stok barang jadi.</Notice>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Hasil produksi" htmlFor="f-m"><NumberInput id="f-m" allowDecimal value={made} onChange={(v) => { setMade(v); setPassed(Math.max((v ?? 0) - (defect ?? 0) - (failed ?? 0), 0)) }} /></Field>
        <Field label="Lolos QC" htmlFor="f-p"><NumberInput id="f-p" allowDecimal value={passed} onChange={setPassed} /></Field>
        <Field label="Cacat" htmlFor="f-d"><NumberInput id="f-d" allowDecimal value={defect} onChange={(v) => { setDefect(v); setPassed(Math.max((made ?? 0) - (v ?? 0) - (failed ?? 0), 0)) }} /></Field>
        <Field label="Gagal" htmlFor="f-f"><NumberInput id="f-f" allowDecimal value={failed} onChange={(v) => { setFailed(v); setPassed(Math.max((made ?? 0) - (defect ?? 0) - (v ?? 0), 0)) }} /></Field>
      </div>
      <Field label="Catatan QC" htmlFor="f-n"><Textarea id="f-n" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Button type="submit" loading={act.isPending}>Selesaikan produksi</Button>
    </form>
  )
}

export default function Production() {
  const { can } = useAuth()
  const edit = can('produksi', 'edit')
  const [page, setPage] = useState(0); const [status, setStatus] = useState('')
  const [creating, setCreating] = useState(false); const [finish, setFinish] = useState<Row | null>(null); const [detail, setDetail] = useState<Row | null>(null)
  const list = useQuery({ queryKey: ['crud', 'production', page, status], placeholderData: (p) => p, queryFn: async () => {
    let q = supabase.from('production_orders').select('*,products(name,unit),product_variants(name),orders(order_no),production_results(*)', { count: 'exact' }); if (status) q = q.eq('status', status)
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(page * size, page * size + size - 1)
    if (error) throw new Error(friendlyError(error)); return { rows: (data ?? []) as Row[], total: count ?? 0 } } })
  const inv = [['crud', 'production'], ['table']]
  const start = useAction((r: Row) => rpc('start_production', { p_production: r.id }), { success: 'Produksi dimulai, bahan dipotong dari stok', invalidate: [...inv, ['crud', 'orders']] })
  const cancel = useAction((r: Row) => run(supabase.from('production_orders').update({ status: 'dibatalkan' }).eq('id', r.id)), { success: 'Perintah produksi dibatalkan', invalidate: inv })
  return (
    <div>
      <PageHeader title="Produksi" description="Rencanakan, mulai, dan selesaikan produksi dengan pencatatan QC. Bahan terpotong saat produksi dimulai; stok barang jadi bertambah saat selesai." actions={edit ? <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>Buat produksi</Button> : undefined} />
      <div className="card overflow-hidden">
        <div className="border-b border-silver p-3"><Select aria-label="Status produksi" className="sm:w-56" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}><option value="">Status: semua</option>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
        {list.isLoading ? <SkeletonRows /> : list.isError ? <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} /> : !list.data?.rows.length ? <EmptyState title="Belum ada produksi" message="Buat perintah produksi dari resep yang sudah disiapkan." /> :
          <DataTable rows={list.data.rows} onRowClick={setDetail} columns={[
            { key: 'n', label: 'No. produksi', primary: true, render: (r) => <span className="tabular-nums">{r.production_no}</span> },
            { key: 'p', label: 'Produk', render: (r) => `${r.products?.name}${r.product_variants?.name && r.product_variants.name !== 'Standar' ? ' - ' + r.product_variants.name : ''}` },
            { key: 'q', label: 'Target', align: 'right', render: (r) => `${number(r.target_qty)} ${r.products?.unit ?? ''}` },
            { key: 'o', label: 'Pesanan', render: (r) => r.orders?.order_no ?? 'Stok umum' },
            { key: 'd', label: 'Rencana', render: (r) => dateOnly(r.scheduled_date) },
            { key: 's', label: 'Status', render: (r) => <Badge tone={ST[r.status]?.tone}>{ST[r.status]?.label}</Badge> },
            { key: 'a', label: 'Aksi', align: 'right', render: (r) => !edit ? null : r.status === 'direncanakan' ? <span className="inline-flex gap-1"><Button size="sm" loading={start.isPending} onClick={() => start.mutate(r)}>Mulai</Button><Button size="sm" variant="ghost" onClick={() => cancel.mutate(r)}>Batalkan</Button></span> : r.status === 'berjalan' ? <Button size="sm" onClick={() => setFinish(r)}>Selesaikan</Button> : null },
          ]} />}
        <Pagination page={page} pageSize={size} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
      <Overlay open={creating} onClose={() => setCreating(false)} title="Buat perintah produksi" variant="drawer">{creating && <CreateForm onDone={() => setCreating(false)} />}</Overlay>
      <Overlay open={finish !== null} onClose={() => setFinish(null)} title={`Selesaikan ${finish?.production_no ?? ''}`}>{finish && <Finish row={finish} onDone={() => setFinish(null)} />}</Overlay>
      <Overlay open={detail !== null} onClose={() => setDetail(null)} title={`Produksi ${detail?.production_no ?? ''}`} variant="drawer">{detail && <div className="space-y-3 text-sm">
        <p>Target {number(detail.target_qty)} {detail.products?.unit}. HPP per satuan (dibekukan saat mulai): <strong className="tabular-nums">{detail.hpp_unit_snapshot != null ? rupiah(detail.hpp_unit_snapshot) : 'belum dimulai'}</strong></p>
        {detail.started_at && <p>Mulai {dateTime(detail.started_at)}{detail.finished_at && `, selesai ${dateTime(detail.finished_at)}`}</p>}
        {(detail.materials_snapshot ?? []).length > 0 && <div><h3 className="mb-1 text-base">Bahan terpakai</h3><ul className="divide-y divide-silver rounded-ctl border border-silver">{detail.materials_snapshot.map((m: Row, i: number) => <li key={i} className="flex justify-between px-3 py-1.5"><span>{m.name}</span><span className="tabular-nums">{number(m.qty)} {m.unit}</span></li>)}</ul></div>}
        {(detail.production_results ?? []).map((r: Row) => <div key={r.id} className="rounded-ctl bg-paper p-3"><p className="font-medium">Hasil QC</p><p>Dihasilkan {number(r.produced_qty)}, lolos {number(r.passed_qty)}, cacat {number(r.defect_qty)}, gagal {number(r.failed_qty)}</p>{r.qc_notes && <p className="text-slate2">{r.qc_notes}</p>}</div>)}
        {detail.notes && <p className="text-slate2">Catatan: {detail.notes}</p>}</div>}</Overlay>
    </div>
  )
}
