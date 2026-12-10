import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { Badge, Button, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, IconButton, Input, Notice, NumberInput, Overlay, PageHeader, Pagination, Select, SkeletonRows, Textarea } from '@/components/ui'
import { ProofLink } from '@/components/OrderTools'
import { ImageField } from '@/components/ImageField'
import { useAuth } from '@/lib/auth'
import { dateOnly, dateTime, number, rupiah, todayJakarta, type Tone } from '@/lib/format'
import { rpc, run, supabase, useAction, useTable } from '@/lib/hooks'
import { friendlyError, type Row } from '@/lib/api'
import { usePaymentMethods } from '@/components/OrderTools'

const ST: Record<string, { label: string; tone: Tone }> = { draft: { label: 'Draf', tone: 'neutral' }, dipesan: { label: 'Dipesan', tone: 'info' }, diterima: { label: 'Diterima', tone: 'ok' }, dibatalkan: { label: 'Dibatalkan', tone: 'bad' } }
const PS: Record<string, { label: string; tone: Tone }> = { belum_dibayar: { label: 'Belum dibayar', tone: 'bad' }, sebagian: { label: 'Dibayar sebagian', tone: 'warn' }, lunas: { label: 'Lunas', tone: 'ok' } }
const newNo = () => `PB${todayJakarta().replace(/-/g, '').slice(2)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
const size = 20

function ItemsEditor({ items, setItems, ings }: { items: Row[]; setItems: (i: Row[]) => void; ings: Row[] }) {
  return (<div><p className="label">Barang yang dibeli</p>
    <ul className="space-y-2">{items.map((it, i) => (
      <li key={i} className="grid grid-cols-[1fr_90px_110px_auto] gap-2">
        <Select aria-label={`Bahan ${i + 1}`} value={it.ingredient_id ?? ''} onChange={(e) => setItems(items.map((x, k) => k === i ? { ...x, ingredient_id: e.target.value, unit_price: x.unit_price ?? ings.find((g) => g.id === e.target.value)?.unit_cost ?? null } : x))}><option value="">Pilih bahan</option>{ings.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}</Select>
        <NumberInput aria-label={`Jumlah ${i + 1}`} allowDecimal value={it.qty ?? null} onChange={(v) => setItems(items.map((x, k) => k === i ? { ...x, qty: v } : x))} />
        <NumberInput aria-label={`Harga satuan ${i + 1}`} allowDecimal value={it.unit_price ?? null} onChange={(v) => setItems(items.map((x, k) => k === i ? { ...x, unit_price: v } : x))} />
        <IconButton label="Hapus baris" onClick={() => setItems(items.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></IconButton></li>))}</ul>
    <p className="mt-1 text-xs text-steel">Kolom: bahan, jumlah, harga per satuan.</p>
    <Button variant="secondary" size="sm" className="mt-2" onClick={() => setItems([...items, { ingredient_id: '', qty: null, unit_price: null }])}>Tambah baris</Button></div>)
}
const itemsTotal = (items: Row[]) => items.reduce((s, i) => s + Number(i.qty ?? 0) * Number(i.unit_price ?? 0), 0)
const itemsValid = (items: Row[]) => items.length > 0 && items.every((i) => i.ingredient_id && Number(i.qty) > 0 && i.unit_price != null && Number(i.unit_price) >= 0)

function CreateForm({ onDone }: { onDone: () => void }) {
  const suppliers = useTable('suppliers', { select: 'id,name', order: 'name' }); const ings = useTable('ingredients', { select: 'id,name,unit,unit_cost', order: 'name' })
  const [sid, setSid] = useState(''); const [date, setDate] = useState(todayJakarta()); const [notes, setNotes] = useState(''); const [items, setItems] = useState<Row[]>([{ ingredient_id: '', qty: null, unit_price: null }])
  const act = useAction(async () => {
    if (!itemsValid(items)) throw new Error('Lengkapi semua baris barang (bahan, jumlah, harga).')
    const p = (await run(supabase.from('purchases').insert({ purchase_no: newNo(), supplier_id: sid || null, purchase_date: date, notes: notes || null }).select('id').single())) as Row
    await run(supabase.from('purchase_items').insert(items.map((i) => ({ purchase_id: p.id, ingredient_id: i.ingredient_id, qty: i.qty, unit_price: i.unit_price }))))
  }, { success: 'Pembelian dibuat sebagai draf', invalidate: [['crud', 'purchases']], onDone })
  return (<form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act.mutate() }}>
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Supplier" htmlFor="b-s"><Select id="b-s" value={sid} onChange={(e) => setSid(e.target.value)}><option value="">Tanpa supplier</option>{suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
      <Field label="Tanggal pembelian" htmlFor="b-d"><Input id="b-d" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field></div>
    <ItemsEditor items={items} setItems={setItems} ings={ings.data ?? []} />
    <p className="text-sm">Total: <strong className="tabular-nums">{rupiah(itemsTotal(items))}</strong></p>
    <Field label="Catatan" htmlFor="b-n"><Textarea id="b-n" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
    <Button type="submit" loading={act.isPending}>Simpan draf pembelian</Button></form>)
}

function Detail({ id, edit }: { id: string; edit: boolean }) {
  const q = useQuery({ queryKey: ['purchase', id], queryFn: async () => { const { data, error } = await supabase.from('purchases').select('*,suppliers(name),purchase_items(*,ingredients(name,unit)),purchase_payments(*)').eq('id', id).single(); if (error) throw new Error(friendlyError(error)); return data as Row } })
  const ings = useTable('ingredients', { select: 'id,name,unit,unit_cost', order: 'name' }); const methods = usePaymentMethods()
  const [amt, setAmt] = useState<number | null>(null); const [method, setMethod] = useState(''); const [confirmRx, setConfirmRx] = useState(false); const [add, setAdd] = useState<Row[]>([])
  const inv = [['purchase', id], ['crud', 'purchases'], ['table'], ['movements']]
  const receive = useAction(() => rpc('receive_purchase', { p_purchase: id }), { success: 'Barang diterima, stok bahan bertambah', invalidate: inv, onDone: () => setConfirmRx(false) })
  const pay = useAction(async () => { if (!amt || amt <= 0) throw new Error('Isi nominal pembayaran.'); await rpc('add_purchase_payment', { p_purchase: id, p_amount: amt, p_method: method || null }) }, { success: 'Pembayaran dicatat', invalidate: inv, onDone: () => setAmt(null) })
  const setStatus = useAction((s: string) => run(supabase.from('purchases').update({ status: s }).eq('id', id)), { success: 'Status diperbarui', invalidate: inv })
  const addItems = useAction(async () => { if (!itemsValid(add)) throw new Error('Lengkapi baris barang.'); await run(supabase.from('purchase_items').insert(add.map((i) => ({ purchase_id: id, ingredient_id: i.ingredient_id, qty: i.qty, unit_price: i.unit_price })))) }, { success: 'Barang ditambahkan', invalidate: inv, onDone: () => setAdd([]) })
  const delItem = useAction((i: Row) => run(supabase.from('purchase_items').delete().eq('id', i.id)), { success: 'Baris dihapus', invalidate: inv })
  const proof = useAction((p: string | null) => run(supabase.from('purchases').update({ proof_path: p }).eq('id', id)), { success: 'Bukti pembelian disimpan', invalidate: inv })
  if (q.isLoading) return <SkeletonRows rows={5} />; if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  const p = q.data!; const open = ['draft', 'dipesan'].includes(p.status)
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap gap-2"><Badge tone={ST[p.status]?.tone}>{ST[p.status]?.label}</Badge><Badge tone={PS[p.payment_status]?.tone}>{PS[p.payment_status]?.label}</Badge></div>
      <p>{p.suppliers?.name ?? 'Tanpa supplier'}, {dateOnly(p.purchase_date)}{p.received_at && `, diterima ${dateTime(p.received_at)}`}</p>
      <ul className="divide-y divide-silver rounded-ctl border border-silver">{(p.purchase_items ?? []).map((i: Row) => <li key={i.id} className="flex items-center justify-between gap-2 px-3 py-2"><span>{i.ingredients?.name}<span className="block text-xs text-steel tabular-nums">{number(i.qty)} {i.ingredients?.unit} x {rupiah(i.unit_price)}</span></span><span className="flex items-center gap-1 tabular-nums">{rupiah(Number(i.qty) * Number(i.unit_price))}{edit && open && <IconButton label="Hapus baris" onClick={() => delItem.mutate(i)}><Trash2 className="h-4 w-4" /></IconButton>}</span></li>)}</ul>
      <p className="text-base font-semibold">Total {rupiah(p.total)} <span className="text-sm font-normal text-steel">(dibayar {rupiah(p.paid_amount)})</span></p>
      {edit && open && <div className="space-y-2 rounded-card border border-silver p-3"><ItemsEditor items={add} setItems={setAdd} ings={ings.data ?? []} />{add.length > 0 && <Button size="sm" loading={addItems.isPending} onClick={() => addItems.mutate()}>Simpan barang tambahan</Button>}</div>}
      <div><p className="label">Nota atau bukti pembelian</p><div className="flex items-center gap-2"><ProofLink bucket="documents" path={p.proof_path} />{edit && <ImageField label="Unggah nota" value={null} onChange={(path) => proof.mutate(path)} bucket="documents" folder="pembelian" opt={{ maxSide: 1800 }} />}</div></div>
      {edit && <div className="flex flex-wrap gap-2">
        {p.status === 'draft' && <Button variant="secondary" onClick={() => setStatus.mutate('dipesan')}>Tandai dipesan</Button>}
        {open && <Button onClick={() => setConfirmRx(true)}>Terima barang</Button>}
        {open && <Button variant="ghost" onClick={() => setStatus.mutate('dibatalkan')}>Batalkan pembelian</Button>}</div>}
      {p.status !== 'dibatalkan' && Number(p.total) > Number(p.paid_amount) && edit && <section className="space-y-2 rounded-card border border-silver p-3"><h3 className="text-base">Catat pembayaran ke supplier</h3>
        <div className="grid gap-2 sm:grid-cols-2"><Field label="Nominal" htmlFor="pb-a"><NumberInput id="pb-a" value={amt} onChange={setAmt} /></Field><Field label="Metode" htmlFor="pb-m"><Select id="pb-m" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Tidak dicatat</option>{methods.data?.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}</Select></Field></div>
        <Button variant="secondary" loading={pay.isPending} onClick={() => pay.mutate()}>Catat pembayaran</Button></section>}
      {(p.purchase_payments ?? []).length > 0 && <ul className="divide-y divide-silver rounded-ctl border border-silver">{p.purchase_payments.map((x: Row) => <li key={x.id} className="flex justify-between px-3 py-1.5"><span>{dateTime(x.paid_at)} {x.method && `(${x.method})`}</span><span className="tabular-nums">{rupiah(x.amount)}</span></li>)}</ul>}
      <ConfirmDialog open={confirmRx} onClose={() => setConfirmRx(false)} title="Terima barang?" confirmLabel="Terima barang" loading={receive.isPending} onConfirm={() => receive.mutate()} message="Stok bahan akan bertambah dan harga bahan diperbarui sesuai pembelian ini. Setelah diterima, item tidak bisa diubah." />
    </div>
  )
}

export default function Purchases() {
  const { can } = useAuth(); const edit = can('pembelian', 'edit')
  const [page, setPage] = useState(0); const [status, setStatus] = useState(''); const [creating, setCreating] = useState(false); const [open, setOpen] = useState<string | null>(null)
  const list = useQuery({ queryKey: ['crud', 'purchases', page, status], placeholderData: (p) => p, queryFn: async () => {
    let q = supabase.from('purchases').select('*,suppliers(name)', { count: 'exact' }); if (status) q = q.eq('status', status)
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(page * size, page * size + size - 1)
    if (error) throw new Error(friendlyError(error)); return { rows: (data ?? []) as Row[], total: count ?? 0 } } })
  return (
    <div>
      <PageHeader title="Pembelian" description="Catat pembelian bahan. Stok bertambah saat barang diterima, bukan saat dipesan." actions={edit ? <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>Buat pembelian</Button> : undefined} />
      <div className="card overflow-hidden">
        <div className="border-b border-silver p-3"><Select aria-label="Status pembelian" className="sm:w-56" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}><option value="">Status: semua</option>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
        {list.isLoading ? <SkeletonRows /> : list.isError ? <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} /> : !list.data?.rows.length ? <EmptyState title="Belum ada pembelian" message="Catat pembelian bahan agar stok dan harga bahan terupdate." /> :
          <DataTable rows={list.data.rows} onRowClick={(r) => setOpen(r.id)} columns={[
            { key: 'n', label: 'No. pembelian', primary: true, render: (r) => <span className="tabular-nums">{r.purchase_no}</span> },
            { key: 's', label: 'Supplier', render: (r) => r.suppliers?.name ?? '-' }, { key: 'd', label: 'Tanggal', render: (r) => dateOnly(r.purchase_date) },
            { key: 't', label: 'Total', align: 'right', render: (r) => rupiah(r.total) },
            { key: 'st', label: 'Status', render: (r) => <Badge tone={ST[r.status]?.tone}>{ST[r.status]?.label}</Badge> },
            { key: 'p', label: 'Pembayaran', render: (r) => <Badge tone={PS[r.payment_status]?.tone}>{PS[r.payment_status]?.label}</Badge> },
          ]} />}
        <Pagination page={page} pageSize={size} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
      <Overlay open={creating} onClose={() => setCreating(false)} title="Buat pembelian" variant="drawer" wide>{creating && <CreateForm onDone={() => setCreating(false)} />}</Overlay>
      <Overlay open={open !== null} onClose={() => setOpen(null)} title="Detail pembelian" variant="drawer" wide>{open && <Detail id={open} edit={edit} />}</Overlay>
    </div>
  )
}
