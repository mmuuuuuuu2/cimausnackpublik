import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { Badge, Button, Checkbox, DataTable, EmptyState, ErrorState, Field, IconButton, Input, Notice, NumberInput, Overlay, PageHeader, Pagination, Select, SkeletonRows, Textarea } from '@/components/ui'
import { ImageField } from '@/components/ImageField'
import { downloadInvoice, usePaymentMethods } from '@/components/OrderTools'
import { useAuth } from '@/lib/auth'
import { ORDER_STATUS, PAYMENT_STATUS, rupiah, SHIPMENT_STATUS } from '@/lib/format'
import { publicUrl } from '@/lib/supabase'
import { rpc, supabase, useAction } from '@/lib/hooks'
import { friendlyError, type Row } from '@/lib/api'

const size = 20
const STATUSES = ['siap_dikemas', 'menunggu_pembayaran_pengiriman', 'siap_dikirim', 'dalam_pengiriman', 'selesai']

function ShipForm({ order, onDone }: { order: Row; onDone: () => void }) {
  const { can } = useAuth(); const edit = can('pengiriman', 'edit')
  const methods = usePaymentMethods()
  const cfg = useQuery({ queryKey: ['shipping-cfg'], queryFn: async () => { const { data } = await supabase.from('settings').select('value').eq('key', 'shipping').maybeSingle(); return (data?.value ?? {}) as { origin_address?: string; couriers?: string[] } } })
  const s: Row = (Array.isArray(order.shipments) ? order.shipments[0] : order.shipments) ?? {}
  const [v, setV] = useState({ method: s.method ?? (order.delivery_method === 'pickup' ? 'pickup' : 'kurir'), courier: s.courier ?? '', tracking_no: s.tracking_no ?? '', origin: s.origin_address ?? '', dest: s.destination_address ?? order.shipping_address ?? '',
    cost: (s.cost ?? order.shipping_cost ?? 0) as number | null, status: s.status ?? 'menunggu', notes: s.notes ?? '', pm: '', issue: false })
  const [photos, setPhotos] = useState<string[]>(s.packing_photos ?? [])
  const set = (k: string, x: unknown) => setV((c) => ({ ...c, [k]: x }))
  const hasInv = (order.invoices ?? []).some((i: Row) => i.type === 'shipping')
  const act = useAction(async () => {
    if (v.method === 'kurir' && v.issue && !(Number(v.cost) > 0)) throw new Error('Isi ongkos kirim sebelum menerbitkan invoice pengiriman.')
    if (v.issue && !v.pm) throw new Error('Pilih metode pembayaran untuk invoice pengiriman.')
    return rpc<Row>('set_shipping', { p_order: order.id, p_payload: { method: v.method, courier: v.courier, tracking_no: v.tracking_no, origin_address: v.origin || cfg.data?.origin_address || null, destination_address: v.dest, cost: v.cost ?? 0, status: v.status, notes: v.notes, payment_method_id: v.pm || null, issue_invoice: v.issue, packing_photos: photos } })
  }, { success: (r) => (r?.locked ? 'Data resi disimpan (tagihan pengiriman sudah dibayar sehingga tidak diubah)' : 'Pengiriman disimpan'), invalidate: [['ship'], ['order'], ['crud', 'orders']], onDone })
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act.mutate() }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Metode" htmlFor="s-m"><Select id="s-m" value={v.method} disabled={!edit} onChange={(e) => set('method', e.target.value)}><option value="kurir">Kurir</option><option value="pickup">Ambil sendiri</option></Select></Field>
        <Field label="Status pengiriman" htmlFor="s-s"><Select id="s-s" value={v.status} disabled={!edit} onChange={(e) => set('status', e.target.value)}>{Object.entries(SHIPMENT_STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        {v.method === 'kurir' && <>
          <Field label="Kurir" htmlFor="s-c"><Input id="s-c" list="couriers" value={v.courier} disabled={!edit} onChange={(e) => set('courier', e.target.value)} /><datalist id="couriers">{(cfg.data?.couriers ?? []).map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Field label="Nomor resi" htmlFor="s-r"><Input id="s-r" value={v.tracking_no} disabled={!edit} onChange={(e) => set('tracking_no', e.target.value)} /></Field>
          <Field label="Ongkos kirim" htmlFor="s-o" hint="Ditagih terpisah dari harga produk."><NumberInput id="s-o" value={v.cost} disabled={!edit} onChange={(x) => set('cost', x)} /></Field></>}
      </div>
      {v.method === 'kurir' && <><Field label="Alamat tujuan" htmlFor="s-d"><Textarea id="s-d" value={v.dest} disabled={!edit} onChange={(e) => set('dest', e.target.value)} /></Field>
        <Field label="Alamat asal" htmlFor="s-a" hint="Kosong berarti memakai alamat asal dari Pengaturan."><Input id="s-a" value={v.origin} disabled={!edit} onChange={(e) => set('origin', e.target.value)} /></Field></>}
      <div><p className="label">Foto packing</p><ul className="mb-2 grid grid-cols-4 gap-2">{photos.map((p) => <li key={p} className="relative"><img src={publicUrl(p, 'packing-photos') ?? ''} alt="Foto packing" width={96} height={96} className="aspect-square w-full rounded-ctl border border-silver object-cover" />{edit && <IconButton label="Hapus foto" className="absolute right-0 top-0 h-8 w-8 bg-white/90" onClick={() => setPhotos(photos.filter((x) => x !== p))}><Trash2 className="h-3.5 w-3.5" /></IconButton>}</li>)}</ul>
        {edit && photos.length < 6 && <ImageField label="Tambah foto packing" value={null} onChange={(p) => p && setPhotos([...photos, p])} bucket="packing-photos" folder={order.order_no} opt={{ maxSide: 1400 }} />}</div>
      <Field label="Catatan" htmlFor="s-n"><Input id="s-n" value={v.notes} disabled={!edit} onChange={(e) => set('notes', e.target.value)} /></Field>
      {edit && v.method === 'kurir' && <div className="space-y-2 rounded-card border border-silver p-3">
        <Checkbox label={hasInv ? 'Perbarui invoice pengiriman' : 'Terbitkan invoice pengiriman'} checked={v.issue} onChange={(c) => set('issue', c)} hint="Pelanggan menerima tagihan ongkir terpisah di halaman pelacakan." />
        {v.issue && <Field label="Metode pembayaran invoice pengiriman" htmlFor="s-pm" hint="Biaya tambahan pembayaran untuk ongkir mengikuti metode ini."><Select id="s-pm" value={v.pm} onChange={(e) => set('pm', e.target.value)}><option value="">Pilih metode</option>{methods.data?.filter((m) => m.is_active && m.show_to_customer).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>}
        {(order.invoices ?? []).filter((i: Row) => i.type === 'shipping').map((i: Row) => <Button key={i.id} size="sm" variant="secondary" onClick={() => downloadInvoice(i, order)}>Unduh {i.invoice_no}</Button>)}</div>}
      {edit && <Button type="submit" loading={act.isPending}>Simpan pengiriman</Button>}
    </form>
  )
}

export default function Shipping() {
  const [page, setPage] = useState(0); const [status, setStatus] = useState(''); const [open, setOpen] = useState<Row | null>(null)
  const list = useQuery({ queryKey: ['ship', page, status], placeholderData: (p) => p, refetchInterval: 30_000, queryFn: async () => {
    let q = supabase.from('orders').select('*,shipments(*),invoices(*)', { count: 'exact' }).in('status', status ? [status] : STATUSES)
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(page * size, page * size + size - 1)
    if (error) throw new Error(friendlyError(error)); return { rows: (data ?? []) as Row[], total: count ?? 0 } } })
  return (
    <div>
      <PageHeader title="Pengiriman" description="Pesanan yang siap dikemas dan dikirim. Isi resi, foto packing, lalu terbitkan invoice ongkos kirim terpisah." />
      <div className="card overflow-hidden">
        <div className="border-b border-silver p-3"><Select aria-label="Status pesanan" className="sm:w-64" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}><option value="">Status: semua tahap kirim</option>{STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS[s].label}</option>)}</Select></div>
        {list.isLoading ? <SkeletonRows /> : list.isError ? <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} /> : !list.data?.rows.length ? <EmptyState title="Belum ada pesanan di tahap pengiriman" message="Pesanan muncul di sini setelah lolos QC dan siap dikemas." /> :
          <DataTable rows={list.data.rows} onRowClick={setOpen} columns={[
            { key: 'n', label: 'Pesanan', primary: true, render: (r) => <span className="tabular-nums">{r.order_no}<span className="block text-xs font-normal text-steel">{r.customer_name}</span></span> },
            { key: 's', label: 'Status', render: (r) => <Badge tone={ORDER_STATUS[r.status]?.tone}>{ORDER_STATUS[r.status]?.label}</Badge> },
            { key: 'm', label: 'Metode', render: (r) => r.delivery_method === 'pickup' ? 'Ambil sendiri' : 'Kirim' },
            { key: 'sh', label: 'Pengiriman', render: (r) => { const s = Array.isArray(r.shipments) ? r.shipments[0] : r.shipments; return s ? SHIPMENT_STATUS[s.status] : 'Belum diisi' } },
            { key: 'o', label: 'Ongkir', align: 'right', render: (r) => Number(r.shipping_total) > 0 ? rupiah(r.shipping_total) : '-' },
            { key: 'p', label: 'Bayar ongkir', render: (r) => <Badge tone={PAYMENT_STATUS[r.shipping_payment_status]?.tone}>{PAYMENT_STATUS[r.shipping_payment_status]?.label}</Badge> },
          ]} />}
        <Pagination page={page} pageSize={size} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
      <Overlay open={open !== null} onClose={() => setOpen(null)} variant="drawer" wide title={`Pengiriman ${open?.order_no ?? ''}`}>{open && <ShipForm key={open.id} order={open} onDone={() => setOpen(null)} />}</Overlay>
    </div>
  )
}
