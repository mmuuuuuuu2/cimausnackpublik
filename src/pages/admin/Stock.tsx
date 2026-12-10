import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CrudPage } from '@/components/crud'
import { Badge, Button, DataTable, EmptyState, ErrorState, Field, Input, NumberInput, Overlay, PageHeader, Pagination, Select, SkeletonRows, Tabs } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { dateTime, number, rupiah } from '@/lib/format'
import { rpc, supabase, useAction, useTable } from '@/lib/hooks'
import { friendlyError, type Row } from '@/lib/api'

function AdjustDialog({ target, onClose }: { target: { type: 'ingredient' | 'variant'; id: string; name: string; unit: string; stock: number } | null; onClose: () => void }) {
  const [delta, setDelta] = useState<number | null>(null); const [why, setWhy] = useState(''); const [dir, setDir] = useState<'masuk' | 'keluar'>('masuk')
  const act = useAction(async () => {
    if (!target) return
    if (!delta || delta <= 0) throw new Error('Isi jumlah lebih dari 0.')
    if (why.trim().length < 3) throw new Error('Isi alasan penyesuaian (misalnya hasil stok opname).')
    await rpc('adjust_stock', { p_item_type: target.type, p_item_id: target.id, p_delta: dir === 'masuk' ? delta : -delta, p_reason: why.trim() })
  }, { success: 'Stok disesuaikan', invalidate: [['crud'], ['table'], ['movements']], onDone: () => { setDelta(null); setWhy(''); onClose() } })
  return (
    <Overlay open={target !== null} onClose={onClose} title="Sesuaikan stok" footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button loading={act.isPending} onClick={() => act.mutate()}>Simpan penyesuaian</Button></>}>
      {target && <div className="space-y-3"><p className="text-sm">{target.name}: stok saat ini <strong className="tabular-nums">{number(target.stock)} {target.unit}</strong></p>
        <Field label="Jenis" htmlFor="ad-d"><Select id="ad-d" value={dir} onChange={(e) => setDir(e.target.value as 'masuk' | 'keluar')}><option value="masuk">Tambah stok</option><option value="keluar">Kurangi stok</option></Select></Field>
        <Field label={`Jumlah (${target.unit})`} htmlFor="ad-q"><NumberInput id="ad-q" allowDecimal value={delta} onChange={setDelta} /></Field>
        <Field label="Alasan" htmlFor="ad-w" hint="Tercatat permanen di riwayat stok."><Input id="ad-w" value={why} onChange={(e) => setWhy(e.target.value)} /></Field></div>}
    </Overlay>
  )
}

function Movements() {
  const [page, setPage] = useState(0); const size = 25
  const q = useQuery({ queryKey: ['movements', page], placeholderData: (p) => p, queryFn: async () => {
    const { data, error, count } = await supabase.from('inventory_movements').select('*', { count: 'exact' }).order('id', { ascending: false }).range(page * size, page * size + size - 1)
    if (error) throw new Error(friendlyError(error)); return { rows: (data ?? []) as Row[], total: count ?? 0 } } })
  return <div className="card overflow-hidden">{q.isLoading ? <SkeletonRows /> : q.isError ? <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /> : !q.data?.rows.length ? <EmptyState title="Belum ada pergerakan stok" /> :
    <DataTable rows={q.data.rows} columns={[
      { key: 'w', label: 'Waktu', primary: true, render: (r) => dateTime(r.created_at) },
      { key: 'i', label: 'Item', render: (r) => <>{r.item_name}<span className="block text-xs text-steel">{r.item_type === 'variant' ? 'Barang jadi' : 'Bahan'}</span></> },
      { key: 'c', label: 'Perubahan', align: 'right', render: (r) => <span className={Number(r.qty_change) < 0 ? 'text-bad' : 'text-ok'}>{Number(r.qty_change) > 0 ? '+' : ''}{number(r.qty_change)}</span> },
      { key: 'a', label: 'Sisa', align: 'right', render: (r) => number(r.qty_after) },
      { key: 's', label: 'Sumber', render: (r) => r.source_type },
      { key: 'r', label: 'Alasan', render: (r) => r.reason ?? '-' },
    ]} />}<Pagination page={page} pageSize={size} total={q.data?.total ?? 0} onPage={setPage} /></div>
}

export default function Stock() {
  const { can } = useAuth()
  const [tab, setTab] = useState<'bahan' | 'jadi' | 'riwayat'>('bahan')
  const [adj, setAdj] = useState<{ type: 'ingredient' | 'variant'; id: string; name: string; unit: string; stock: number } | null>(null)
  const suppliers = useTable('suppliers', { select: 'id,name', order: 'name' })
  const finished = useTable('product_variants', { select: 'id,name,stock_qty,track_stock,is_archived,products(name,unit,is_archived)', order: 'name' })
  const edit = can('stok', 'edit')
  return (
    <div>
      <Tabs label="Jenis stok" value={tab} onChange={setTab} tabs={[{ id: 'bahan', label: 'Bahan dan kemasan' }, { id: 'jadi', label: 'Barang jadi' }, { id: 'riwayat', label: 'Riwayat stok' }]} />
      {tab === 'bahan' && <CrudPage module="stok" table="ingredients" title="Bahan dan kemasan" singular="Bahan" description="Stok berkurang otomatis saat produksi dimulai dan bertambah saat pembelian diterima. Untuk koreksi, gunakan Sesuaikan stok agar tercatat."
        orderBy={[{ column: 'name' }]} searchColumns={['name']} deletable defaults={{ kind: 'bahan', unit: 'gram', min_stock: 0, unit_cost: 0, is_active: true }}
        filter={{ key: 'kind', label: 'Jenis', options: [{ value: 'bahan', label: 'Bahan' }, { value: 'kemasan', label: 'Kemasan' }] }}
        columns={[
          { key: 'n', label: 'Nama', primary: true, render: (r) => r.name },
          { key: 'k', label: 'Jenis', render: (r) => r.kind === 'kemasan' ? 'Kemasan' : 'Bahan' },
          { key: 's', label: 'Stok', align: 'right', render: (r) => <span className="inline-flex items-center gap-2">{number(r.stock_qty)} {r.unit}{Number(r.min_stock) > 0 && Number(r.stock_qty) <= Number(r.min_stock) && <Badge tone="bad">Menipis</Badge>}</span> },
          { key: 'm', label: 'Batas minimal', align: 'right', render: (r) => number(r.min_stock) },
          { key: 'c', label: 'Harga per satuan', align: 'right', render: (r) => rupiah(r.unit_cost) },
          ...(edit ? [{ key: 'adj', label: 'Stok', render: (r: Row) => <Button size="sm" variant="secondary" onClick={() => setAdj({ type: 'ingredient', id: r.id, name: r.name, unit: r.unit, stock: Number(r.stock_qty) })}>Sesuaikan</Button> }] : []),
        ]}
        fields={[
          { key: 'name', label: 'Nama', type: 'text', required: true, half: true },
          { key: 'kind', label: 'Jenis', type: 'select', required: true, half: true, options: [{ value: 'bahan', label: 'Bahan' }, { value: 'kemasan', label: 'Kemasan' }] },
          { key: 'unit', label: 'Satuan (gram, ml, pcs)', type: 'text', required: true, half: true },
          { key: 'min_stock', label: 'Batas stok minimal', type: 'number', min: 0, half: true, hint: 'Notifikasi muncul saat stok sama atau di bawah batas.' },
          { key: 'unit_cost', label: 'Harga per satuan', type: 'number', min: 0, half: true, hint: 'Diperbarui otomatis dari pembelian yang diterima.' },
          { key: 'supplier_id', label: 'Supplier utama', type: 'select', half: true, options: (suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name })) },
          { key: 'note', label: 'Catatan', type: 'textarea' },
          { key: 'is_active', label: 'Aktif', type: 'bool' },
        ]} />}
      {tab === 'jadi' && <div><PageHeader title="Barang jadi" description="Stok produk jadi per varian. Hanya varian dengan Lacak stok aktif yang membatasi pesanan. Stok bertambah dari hasil produksi lolos QC." />
        <div className="card overflow-hidden">{finished.isLoading ? <SkeletonRows /> : finished.isError ? <ErrorState message={(finished.error as Error).message} onRetry={() => finished.refetch()} /> : (
          <DataTable rows={(finished.data ?? []).filter((v) => !v.is_archived && !v.products?.is_archived)} columns={[
            { key: 'n', label: 'Produk', primary: true, render: (r) => `${r.products?.name}${r.name !== 'Standar' ? ' - ' + r.name : ''}` },
            { key: 't', label: 'Lacak stok', render: (r) => <Badge tone={r.track_stock ? 'info' : 'neutral'}>{r.track_stock ? 'Ya' : 'Tidak'}</Badge> },
            { key: 's', label: 'Stok', align: 'right', render: (r) => number(r.stock_qty) },
            ...(edit ? [{ key: 'a', label: 'Stok', render: (r: Row) => <Button size="sm" variant="secondary" onClick={() => setAdj({ type: 'variant', id: r.id, name: `${r.products?.name} ${r.name}`, unit: r.products?.unit ?? 'pcs', stock: Number(r.stock_qty) })}>Sesuaikan</Button> }] : []),
          ]} />)}</div></div>}
      {tab === 'riwayat' && <div><PageHeader title="Riwayat stok" description="Setiap perubahan stok bahan dan barang jadi tercatat dan tidak bisa diubah." /><Movements /></div>}
      <AdjustDialog target={adj} onClose={() => setAdj(null)} />
    </div>
  )
}
