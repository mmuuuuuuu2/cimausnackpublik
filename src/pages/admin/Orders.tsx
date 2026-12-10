import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, FileText, Plus, Trash2 } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, DataTable, EmptyState, ErrorState, Field, Input, Notice, NumberInput, Overlay, PageHeader, Pagination, Select, SkeletonRows, Tabs, Textarea, useToast } from '@/components/ui'
import { downloadInvoice, ProofLink, RecordPaymentForm, usePaymentMethods } from '@/components/OrderTools'
import { useAuth } from '@/lib/auth'
import { dateTime, ORDER_STATUS, PAYMENT_STATUS, PRICE_RULE, rupiah, waLink } from '@/lib/format'
import { likeEscape, rpc, supabase, useAction, useTable } from '@/lib/hooks'
import { friendlyError, type Row } from '@/lib/api'
import { useQuote } from '@/pages/shop/shared'

const size = 20

function Detail({ id, onClose }: { id: string; onClose: () => void }) {
  const { can } = useAuth()
  const toast = useToast()
  const edit = can('pesanan', 'edit')
  const [tab, setTab] = useState<'ringkas' | 'bayar' | 'riwayat'>('ringkas')
  const q = useQuery({
    queryKey: ['order', id], refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('orders').select('*,order_items(*),order_status_history(*),payments(*),shipments(*),invoices(*),refunds(*)').eq('id', id).single()
      if (error) throw new Error(friendlyError(error))
      return data as Row
    },
  })
  const flow = useTable('order_status_flow')
  const [to, setTo] = useState(''); const [note, setNote] = useState('')
  const [adj, setAdj] = useState<number | null>(null); const [adjWhy, setAdjWhy] = useState('')
  const inv = [['order', id], ['crud', 'orders']]
  const setStatus = useAction(async () => { if (!to) throw new Error('Pilih status tujuan.'); if (to === 'dibatalkan' && note.trim().length < 3) throw new Error('Isi alasan pembatalan.'); await rpc('set_order_status', { p_order: id, p_to: to, p_note: note.trim() || null }) },
    { success: 'Status pesanan diperbarui', invalidate: inv, onDone: () => { setTo(''); setNote('') } })
  const apply = useAction(async () => { if (adj == null || adj === 0) throw new Error('Isi nominal penyesuaian (boleh negatif).'); if (adjWhy.trim().length < 3) throw new Error('Isi alasan penyesuaian.'); return rpc<Row>('apply_adjustment', { p_order: id, p_amount: adj, p_reason: adjWhy.trim() }) },
    { success: (r) => (r?.status === 'pending' || r?.pending ? 'Penyesuaian dikirim dan menunggu persetujuan owner' : 'Penyesuaian diterapkan'), invalidate: inv, onDone: () => { setAdj(null); setAdjWhy('') } })
  const decide = useAction((approve: boolean) => rpc('decide_adjustment', { p_order: id, p_approve: approve }), { success: 'Keputusan disimpan', invalidate: inv })

  if (q.isLoading) return <SkeletonRows rows={6} />
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  const o = q.data!
  const next = (flow.data ?? []).filter((f) => f.from_status === o.status).map((f) => f.to_status)
  const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: 'neutral' as const }
  const ship = Array.isArray(o.shipments) ? o.shipments[0] : o.shipments
  const link = `${window.location.origin}/pesanan/${o.track_token}`
  const wa = waLink(o.customer_phone, `Halo ${o.customer_name}, pesanan ${o.order_no} Anda bisa dilacak di ${link}`)
  const hist = [...(o.order_status_history ?? [])].sort((a: Row, b: Row) => +new Date(a.created_at) - +new Date(b.created_at))
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={st.tone}>{st.label}</Badge><Badge tone={PAYMENT_STATUS[o.payment_status]?.tone}>{PAYMENT_STATUS[o.payment_status]?.label}</Badge>{o.source === 'admin' && <Badge>Dibuat admin</Badge>}</div>
      <div className="rounded-ctl bg-paper p-3 text-sm"><p className="font-semibold">{o.customer_name}</p><p>{o.customer_phone}{o.customer_email && `, ${o.customer_email}`}</p><p className="mt-1 text-slate2">{o.delivery_method === 'pickup' ? 'Ambil sendiri' : o.shipping_address}</p>{o.notes && <p className="mt-1 text-slate2">Catatan: {o.notes}</p>}
        <div className="mt-2 flex flex-wrap gap-2">{wa && <a className="inline-flex min-h-[36px] items-center rounded-ctl border border-cool px-3 text-sm font-medium hover:bg-white" href={wa} target="_blank" rel="noreferrer">Kirim tautan lewat WhatsApp</a>}
          <Button size="sm" variant="secondary" icon={<Copy className="h-3.5 w-3.5" />} onClick={async () => { try { await navigator.clipboard.writeText(link); toast.push('ok', 'Tautan pelacakan disalin') } catch { toast.push('bad', 'Browser menolak menyalin. Salin manual: ' + link) } }}>Salin tautan pelacakan</Button></div></div>
      <Tabs label="Bagian pesanan" value={tab} onChange={setTab} tabs={[{ id: 'ringkas', label: 'Ringkasan' }, { id: 'bayar', label: 'Pembayaran', count: (o.payments ?? []).length }, { id: 'riwayat', label: 'Riwayat' }]} />

      {tab === 'ringkas' && <>
        <div className="scroll-x"><table className="w-full min-w-[480px] text-sm"><thead className="text-left text-xs text-steel"><tr><th className="py-1 font-semibold">Produk</th><th className="py-1 text-right font-semibold">Jml</th><th className="py-1 text-right font-semibold">Harga</th><th className="py-1 text-right font-semibold">Subtotal</th></tr></thead>
          <tbody className="divide-y divide-silver">{(o.order_items ?? []).map((i: Row) => <tr key={i.id}><td className="py-1.5">{i.product_name}{i.variant_name && i.variant_name !== i.product_name ? ` (${i.variant_name})` : ''}<span className="block text-xs text-steel">{[PRICE_RULE[i.price_rule], i.promo_name].filter(Boolean).join(', ')}</span></td><td className="py-1.5 text-right tabular-nums">{i.qty}</td><td className="py-1.5 text-right tabular-nums">{rupiah(i.unit_price)}</td><td className="py-1.5 text-right tabular-nums">{rupiah(i.subtotal)}</td></tr>)}</tbody></table></div>
        <dl className="space-y-1 border-t border-silver pt-3 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{rupiah(o.subtotal)}</dd></div>
          {Number(o.order_discount) > 0 && <div className="flex justify-between"><dt>Potongan pesanan</dt><dd className="tabular-nums">-{rupiah(o.order_discount)}</dd></div>}
          {Number(o.adjustment_amount) !== 0 && <div className="flex justify-between"><dt>Penyesuaian{o.adjustment_reason && ` (${o.adjustment_reason})`}</dt><dd className="tabular-nums">{rupiah(o.adjustment_amount)}</dd></div>}
          <div className="flex justify-between"><dt>Biaya tambahan pembayaran ({o.payment_method_snapshot?.name ?? '-'})</dt><dd className="tabular-nums">{rupiah(o.payment_fee)}</dd></div>
          <div className="flex justify-between text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{rupiah(o.total)}</dd></div>
          {o.pay_mode === 'dp' && <div className="flex justify-between"><dt>DP yang disepakati</dt><dd className="tabular-nums">{rupiah(o.dp_amount)}</dd></div>}
          <div className="flex justify-between"><dt>Sudah dibayar</dt><dd className="tabular-nums">{rupiah(o.paid_total)}</dd></div>
          <div className="flex justify-between font-medium"><dt>Sisa</dt><dd className="tabular-nums">{rupiah(Math.max(Number(o.total) - Number(o.paid_total), 0))}</dd></div>
          {Number(o.shipping_total) > 0 && <div className="flex justify-between border-t border-silver pt-1"><dt>Ongkos kirim (invoice terpisah), dibayar {rupiah(o.shipping_paid)}</dt><dd className="tabular-nums">{rupiah(o.shipping_total)}</dd></div>}
        </dl>
        {o.pending_adjustment != null && <Notice tone="warn" title={`Penyesuaian ${rupiah(o.pending_adjustment)} menunggu persetujuan`}>{o.pending_adjustment_reason}{edit && <span className="mt-2 flex gap-2"><Button size="sm" loading={decide.isPending} onClick={() => decide.mutate(true)}>Setujui</Button><Button size="sm" variant="secondary" loading={decide.isPending} onClick={() => decide.mutate(false)}>Tolak</Button></span>}</Notice>}
        {ship && <p className="text-sm">Pengiriman: {ship.courier ?? '-'} {ship.tracking_no && `(resi ${ship.tracking_no})`} <Badge tone="info">{ship.status}</Badge></p>}
        {(o.invoices ?? []).length > 0 && <div className="flex flex-wrap gap-2">{o.invoices.map((i: Row) => <Button key={i.id} size="sm" variant="secondary" icon={<FileText className="h-3.5 w-3.5" />} onClick={() => downloadInvoice(i, o).catch((e) => toast.push('bad', friendlyError(e)))}>{i.type === 'shipping' ? 'Invoice pengiriman' : 'Invoice'} {i.invoice_no}</Button>)}</div>}

        {edit && o.status !== 'selesai' && o.status !== 'dibatalkan' && (
          <section className="space-y-3 rounded-card border border-silver p-3" aria-label="Ubah status">
            <h3 className="text-base">Ubah status</h3>
            {next.length === 0 ? <p className="text-sm text-steel">Status berikutnya berubah otomatis (misalnya setelah pembayaran diverifikasi).</p> : <>
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Pindah ke" htmlFor="st"><Select id="st" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Pilih status</option>{next.map((s) => <option key={s} value={s}>{ORDER_STATUS[s]?.label ?? s}</option>)}</Select></Field>
                <Field label={to === 'dibatalkan' ? 'Alasan pembatalan' : 'Catatan (tampil di riwayat)'} htmlFor="stn"><Input id="stn" value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
              {to === 'dibatalkan' && <Notice tone="warn">Membatalkan pesanan mengembalikan stok barang jadi yang sudah dipotong.</Notice>}
              <Button variant={to === 'dibatalkan' ? 'danger' : 'primary'} loading={setStatus.isPending} onClick={() => setStatus.mutate()}>Simpan status</Button></>}
          </section>)}
        {edit && o.status !== 'dibatalkan' && (
          <section className="space-y-3 rounded-card border border-silver p-3" aria-label="Penyesuaian harga">
            <h3 className="text-base">Penyesuaian harga manual</h3>
            <p className="text-sm text-steel">Nominal negatif untuk potongan. Di atas batas yang diatur owner, penyesuaian menunggu persetujuan owner.</p>
            <div className="grid gap-3 sm:grid-cols-2"><Field label="Nominal" htmlFor="adj"><NumberInput id="adj" allowNegative value={adj} onChange={setAdj} /></Field><Field label="Alasan" htmlFor="adjw"><Input id="adjw" value={adjWhy} onChange={(e) => setAdjWhy(e.target.value)} /></Field></div>
            <Button variant="secondary" loading={apply.isPending} onClick={() => apply.mutate()}>Terapkan penyesuaian</Button>
          </section>)}
      </>}

      {tab === 'bayar' && <>
        {(o.payments ?? []).length === 0 ? <EmptyState title="Belum ada pembayaran" message="Pembayaran dari pelanggan atau yang Anda catat muncul di sini." /> :
          <ul className="divide-y divide-silver rounded-ctl border border-silver text-sm">{[...o.payments].sort((a: Row, b: Row) => +new Date(b.created_at) - +new Date(a.created_at)).map((p: Row) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"><span><span className="font-medium tabular-nums">{rupiah(p.amount)}</span> ({p.kind === 'shipping' ? 'ongkir' : 'pesanan'}, {p.method ?? '-'})<span className="block text-xs text-steel">{dateTime(p.paid_at)}, {p.source === 'admin' ? 'dicatat admin' : 'dari pelanggan'}{p.note && `, ${p.note}`}</span></span>
              <span className="flex items-center gap-2"><Badge tone={PAYMENT_STATUS[p.status]?.tone}>{PAYMENT_STATUS[p.status]?.label ?? p.status}</Badge><ProofLink path={p.proof_path} /></span></li>))}</ul>}
        <p className="text-sm text-steel">Verifikasi bukti dari pelanggan dilakukan di menu Transaksi.</p>
        {can('transaksi', 'edit') && o.status !== 'dibatalkan' && <section className="space-y-3 rounded-card border border-silver p-3"><h3 className="text-base">Catat pembayaran manual</h3><RecordPaymentForm order={o} onDone={() => undefined} /></section>}
      </>}

      {tab === 'riwayat' && <ol className="space-y-2 text-sm">{hist.map((h: Row) => <li key={h.id} className="rounded-ctl border border-silver px-3 py-2"><span className="font-medium">{ORDER_STATUS[h.to_status]?.label ?? h.to_status}</span><span className="block text-xs text-steel">{dateTime(h.created_at)}{!h.is_public && ' (internal)'}</span>{h.note && <span className="block text-slate2">{h.note}</span>}</li>)}</ol>}
    </div>
  )
}

function CreateOrder({ onClose, onCreated }: { onClose: () => void; onCreated: (r: Row) => void }) {
  const methods = usePaymentMethods()
  const products = useTable('products', { select: 'id,name,is_published,is_archived,product_variants(id,name,is_archived,is_available)', order: 'name' })
  const [c, setC] = useState({ name: '', phone: '', email: '', address: '' })
  const [delivery, setDelivery] = useState<'kirim' | 'pickup'>('pickup')
  const [pm, setPm] = useState(''); const [mode, setMode] = useState<'full' | 'dp'>('full'); const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<{ variant_id: string; qty: number | null }[]>([{ variant_id: '', qty: 1 }])
  const [key] = useState(() => crypto.randomUUID())
  const items = lines.filter((l) => l.variant_id && l.qty && l.qty > 0).map((l) => ({ variant_id: l.variant_id, qty: l.qty! }))
  const quote = useQuote(items, { phone: c.phone.replace(/\D/g, '').length >= 9 ? c.phone : null, paymentMethodId: pm || null, payMode: mode })
  const act = useAction(async () => {
    if (!items.length) throw new Error('Tambahkan minimal satu produk.')
    return rpc<Row>('admin_create_order', { p_payload: { idempotency_key: key, customer: { name: c.name, phone: c.phone, email: c.email || null, address: delivery === 'kirim' ? c.address : null }, delivery_method: delivery, notes: notes || null, payment_method_id: pm, pay_mode: mode, items } })
  }, { success: (r) => `Pesanan ${r.order_no} dibuat`, invalidate: [['crud', 'orders']], onDone: onCreated })
  const variantsFlat = (products.data ?? []).filter((p) => !p.is_archived).flatMap((p) => (p.product_variants ?? []).filter((v: Row) => !v.is_archived && v.is_available).map((v: Row) => ({ id: v.id, label: `${p.name}${v.name !== 'Standar' ? ' - ' + v.name : ''}` })))
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act.mutate() }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama pelanggan" htmlFor="c-n"><Input id="c-n" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
        <Field label="Nomor WhatsApp" htmlFor="c-p"><Input id="c-p" type="tel" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></Field>
        <Field label="Email (opsional)" htmlFor="c-e"><Input id="c-e" type="email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></Field>
        <Field label="Pengambilan" htmlFor="c-d"><Select id="c-d" value={delivery} onChange={(e) => setDelivery(e.target.value as 'kirim' | 'pickup')}><option value="pickup">Ambil sendiri</option><option value="kirim">Dikirim</option></Select></Field>
      </div>
      {delivery === 'kirim' && <Field label="Alamat pengiriman" htmlFor="c-a"><Textarea id="c-a" value={c.address} onChange={(e) => setC({ ...c, address: e.target.value })} /></Field>}
      <div><p className="label">Produk</p><ul className="space-y-2">{lines.map((l, i) => (
        <li key={i} className="grid grid-cols-[1fr_90px_auto] gap-2"><Select aria-label={`Produk ${i + 1}`} value={l.variant_id} onChange={(e) => setLines(lines.map((x, k) => k === i ? { ...x, variant_id: e.target.value } : x))}><option value="">Pilih produk</option>{variantsFlat.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}</Select>
          <NumberInput aria-label={`Jumlah ${i + 1}`} value={l.qty} onChange={(n) => setLines(lines.map((x, k) => k === i ? { ...x, qty: n } : x))} />
          <Button variant="ghost" aria-label="Hapus baris" onClick={() => setLines(lines.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button></li>))}</ul>
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => setLines([...lines, { variant_id: '', qty: 1 }])}>Tambah produk</Button></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Metode pembayaran" htmlFor="c-m"><Select id="c-m" value={pm} onChange={(e) => setPm(e.target.value)}><option value="">Pilih metode</option>{methods.data?.filter((m) => m.is_active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select></Field>
        <Field label="Pembayaran" htmlFor="c-pm"><Select id="c-pm" value={mode} onChange={(e) => setMode(e.target.value as 'full' | 'dp')}><option value="full">Lunas</option><option value="dp">DP</option></Select></Field>
      </div>
      <Field label="Catatan" htmlFor="c-nt"><Input id="c-nt" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {quote.data && <p className="rounded-ctl bg-paper p-3 text-sm">Total <strong className="tabular-nums">{rupiah(quote.data.total)}</strong>{mode === 'dp' && <> | DP <strong className="tabular-nums">{rupiah(quote.data.dp_amount)}</strong></>} (termasuk biaya tambahan pembayaran {rupiah(quote.data.payment_fee)}). Harga dihitung server.</p>}
      {quote.isError && <Notice tone="bad">{(quote.error as Error).message}</Notice>}
      <div className="flex justify-end gap-2 border-t border-silver pt-4"><Button variant="secondary" onClick={onClose}>Batal</Button><Button type="submit" loading={act.isPending} disabled={!pm || !c.name || !c.phone}>Buat pesanan</Button></div>
    </form>
  )
}

export default function Orders() {
  const { can } = useAuth()
  const [sp, setSp] = useSearchParams()
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState(''); const [deb, setDeb] = useState('')
  const [status, setStatus] = useState(''); const [pay, setPay] = useState('')
  const [creating, setCreating] = useState(false)
  const open = sp.get('id')
  useEffect(() => { const t = setTimeout(() => { setDeb(search); setPage(0) }, 300); return () => clearTimeout(t) }, [search])
  const list = useQuery({
    queryKey: ['crud', 'orders', page, deb, status, pay], placeholderData: (p) => p, refetchInterval: 30_000,
    queryFn: async () => {
      let q = supabase.from('orders').select('id,order_no,customer_name,customer_phone,status,payment_status,total,paid_total,created_at,delivery_method', { count: 'exact' })
      if (deb) q = q.or(`order_no.ilike.%${likeEscape(deb)}%,customer_name.ilike.%${likeEscape(deb)}%,customer_phone.ilike.%${likeEscape(deb)}%`)
      if (status) q = q.eq('status', status); if (pay) q = q.eq('payment_status', pay)
      const { data, error, count } = await q.order('created_at', { ascending: false }).range(page * size, page * size + size - 1)
      if (error) throw new Error(friendlyError(error))
      return { rows: (data ?? []) as Row[], total: count ?? 0 }
    },
  })
  const close = () => { const n = new URLSearchParams(sp); n.delete('id'); setSp(n, { replace: true }) }
  return (
    <div>
      <PageHeader title="Pesanan" description="Semua pesanan dari website dan yang dibuat admin." actions={can('pesanan', 'edit') ? <Button icon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>Buat pesanan</Button> : undefined} />
      <div className="card overflow-hidden">
        <div className="grid gap-2 border-b border-silver p-3 sm:grid-cols-[1fr_200px_200px]">
          <Input type="search" aria-label="Cari pesanan" placeholder="Cari nomor, nama, atau WhatsApp" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select aria-label="Status pesanan" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}><option value="">Status: semua</option>{Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
          <Select aria-label="Status pembayaran" value={pay} onChange={(e) => { setPay(e.target.value); setPage(0) }}><option value="">Pembayaran: semua</option>{['belum_dibayar', 'menunggu_verifikasi', 'dibayar_sebagian', 'lunas', 'ditolak', 'dikembalikan'].map((k) => <option key={k} value={k}>{PAYMENT_STATUS[k].label}</option>)}</Select>
        </div>
        {list.isLoading ? <SkeletonRows /> : list.isError ? <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} />
          : !list.data?.rows.length ? <EmptyState title={deb || status || pay ? 'Tidak ada pesanan yang cocok' : 'Belum ada pesanan'} message={deb || status || pay ? 'Ubah kata kunci atau filter.' : 'Pesanan dari website akan muncul di sini secara otomatis.'} />
          : <DataTable rows={list.data.rows} onRowClick={(r) => setSp({ id: r.id })} columns={[
            { key: 'no', label: 'Pesanan', primary: true, render: (r) => <span className="tabular-nums">{r.order_no}</span> },
            { key: 'c', label: 'Pelanggan', render: (r) => r.customer_name },
            { key: 'd', label: 'Tanggal', render: (r) => dateTime(r.created_at) },
            { key: 't', label: 'Total', align: 'right', render: (r) => rupiah(r.total) },
            { key: 's', label: 'Status', render: (r) => <Badge tone={ORDER_STATUS[r.status]?.tone}>{ORDER_STATUS[r.status]?.label ?? r.status}</Badge> },
            { key: 'p', label: 'Pembayaran', render: (r) => <Badge tone={PAYMENT_STATUS[r.payment_status]?.tone}>{PAYMENT_STATUS[r.payment_status]?.label}</Badge> },
          ]} />}
        <Pagination page={page} pageSize={size} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
      <Overlay open={Boolean(open)} onClose={close} variant="drawer" wide title="Detail pesanan">{open && <Detail key={open} id={open} onClose={close} />}</Overlay>
      <Overlay open={creating} onClose={() => setCreating(false)} variant="drawer" wide title="Buat pesanan"><CreateOrder onClose={() => setCreating(false)} onCreated={() => setCreating(false)} /></Overlay>
    </div>
  )
}
