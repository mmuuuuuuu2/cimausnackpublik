import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Circle, FileText, Upload } from 'lucide-react'
import { rpc } from '@/lib/api'
import { publicUrl } from '@/lib/supabase'
import { uploadProof, validateFile } from '@/lib/storage'
import { buildInvoicePdf } from '@/lib/invoicePdf'
import { COMPLAINT_CATEGORY, dateTime, ORDER_FLOW, ORDER_STATUS, PAYMENT_STATUS, rupiah, SHIPMENT_STATUS } from '@/lib/format'
import { saveOrder } from '@/lib/cart'
import { Badge, Button, cx, ErrorState, Field, Input, Notice, NumberInput, Select, Skeleton, Textarea, useToast } from '@/components/ui'

interface Track {
  order: Record<string, any>
  items: { product_name: string; variant_name: string | null; qty: number; unit_price: number; discount: number; subtotal: number; unit: string | null }[]
  history: { status: string; at: string }[]
  payments: { kind: 'product' | 'shipping'; amount: number; status: string; paid_at: string; reject_note: string | null }[]
  payment_method: PM | null
  shipping_payment_method: PM | null
  shipment: { method: string; courier: string | null; tracking_no: string | null; status: string; packing_photos: string[]; shipped_at: string | null } | null
  production: { status: string } | null
  invoices: { type: 'product' | 'shipping'; invoice_no: string }[]
  complaints: { id: string; category: string; status: string; created_at: string; resolution_note: string | null; messages: { author: string; body: string; at: string }[] }[]
}
interface PM { name: string; kind: string; account_name: string | null; account_number: string | null; instructions: string | null; qris_path: string | null }

function PayBox({ token, kind, owed, pm, pending }: { token: string; kind: 'product' | 'shipping'; owed: number; pm: PM | null; pending: number }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [amount, setAmount] = useState<number | null>(owed)
  const [note, setNote] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const m = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Pilih foto atau PDF bukti pembayaran.')
      const bad = validateFile(file, true); if (bad) throw new Error(bad)
      if (!amount || amount <= 0) throw new Error('Isi jumlah yang Anda transfer.')
      const up = await uploadProof('payment-proofs', token, file)
      await rpc('submit_payment_proof', { p_token: token, p_kind: kind, p_amount: amount, p_method: pm?.name ?? null, p_proof_path: up.path, p_note: note.trim() || null })
    },
    onSuccess: () => { setFile(null); setNote(''); setErr(null); if (input.current) input.current.value = ''; toast.push('ok', 'Bukti pembayaran terkirim. Admin akan memverifikasinya.'); qc.invalidateQueries({ queryKey: ['track', token] }) },
    onError: (e: Error) => setErr(e.message),
  })
  const qris = publicUrl(pm?.qris_path)
  return (
    <section className="space-y-3 rounded-card border border-honey bg-white p-4" aria-label={kind === 'shipping' ? 'Pembayaran ongkos kirim' : 'Pembayaran pesanan'}>
      <h2 className="text-lg">{kind === 'shipping' ? 'Bayar ongkos kirim' : 'Bayar pesanan'}</h2>
      <p className="text-sm text-slate2">Jumlah yang perlu dibayar: <strong className="text-base text-midnight tabular-nums">{rupiah(owed)}</strong>{pending > 0 && <span className="block text-xs text-steel">Sudah ada pembayaran {rupiah(pending)} yang menunggu verifikasi.</span>}</p>
      {pm ? (
        <div className="rounded-ctl bg-paper p-3 text-sm">
          <p className="font-semibold">{pm.name}</p>
          {pm.account_number && <p className="tabular-nums">{pm.account_number}{pm.account_name && <span> a.n. {pm.account_name}</span>}</p>}
          {pm.instructions && <p className="mt-1 whitespace-pre-line text-slate2">{pm.instructions}</p>}
          {qris && <img src={qris} alt={`Kode QRIS ${pm.name}`} width={240} height={240} className="mt-2 w-full max-w-[240px] rounded-ctl border border-silver bg-white" />}
        </div>
      ) : <Notice tone="warn">Informasi pembayaran belum tersedia. Hubungi admin lewat halaman Kontak.</Notice>}
      <form className="space-y-3" onSubmit={(e: FormEvent) => { e.preventDefault(); setErr(null); m.mutate() }}>
        <Field label="Jumlah yang ditransfer" htmlFor={`amt-${kind}`}><NumberInput id={`amt-${kind}`} value={amount} onChange={setAmount} /></Field>
        <Field label="Bukti pembayaran (foto atau PDF)" htmlFor={`file-${kind}`}><input ref={input} id={`file-${kind}`} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="input py-2" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <Field label="Catatan (opsional)" htmlFor={`note-${kind}`}><Input id={`note-${kind}`} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></Field>
        {err && <Notice tone="bad">{err}</Notice>}
        <Button type="submit" variant="accent" loading={m.isPending} icon={<Upload className="h-4 w-4" />}>Kirim bukti pembayaran</Button>
      </form>
    </section>
  )
}

function Complaints({ token, data }: { token: string; data: Track }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [cat, setCat] = useState('produk_rusak')
  const [desc, setDesc] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [reply, setReply] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: async () => {
      for (const f of files) { const b = validateFile(f); if (b) throw new Error(b) }
      const paths: string[] = []
      for (const f of files.slice(0, 5)) paths.push((await uploadProof('complaint-files', token, f)).path)
      await rpc('submit_complaint', { p_token: token, p_category: cat, p_description: desc, p_attachments: paths })
    },
    onSuccess: () => { setOpen(false); setDesc(''); setFiles([]); setErr(null); toast.push('ok', 'Komplain terkirim. Admin akan menindaklanjuti.'); qc.invalidateQueries({ queryKey: ['track', token] }) },
    onError: (e: Error) => setErr(e.message),
  })
  const send = useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) => rpc('add_complaint_message', { p_token: token, p_complaint: id, p_body: body }),
    onSuccess: (_d, v) => { setReply((r) => ({ ...r, [v.id]: '' })); qc.invalidateQueries({ queryKey: ['track', token] }) },
    onError: (e: Error) => toast.push('bad', e.message),
  })
  return (
    <section className="space-y-3 rounded-card border border-silver bg-white p-4" aria-labelledby="komplain">
      <div className="flex items-center justify-between gap-3"><h2 id="komplain" className="text-lg">Komplain</h2>{!open && <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>Ajukan komplain</Button>}</div>
      {open && (
        <form className="space-y-3 rounded-ctl bg-paper p-3" onSubmit={(e) => { e.preventDefault(); setErr(null); create.mutate() }}>
          <Field label="Jenis masalah" htmlFor="ccat"><Select id="ccat" value={cat} onChange={(e) => setCat(e.target.value)}>{Object.entries(COMPLAINT_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Ceritakan masalahnya" htmlFor="cdesc" hint="Minimal 10 karakter."><Textarea id="cdesc" value={desc} maxLength={2000} onChange={(e) => setDesc(e.target.value)} /></Field>
          <Field label="Foto pendukung (maksimal 5)" htmlFor="cfiles"><input id="cfiles" type="file" multiple accept="image/jpeg,image/png,image/webp" className="input py-2" onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} /></Field>
          {err && <Notice tone="bad">{err}</Notice>}
          <div className="flex gap-2"><Button type="submit" loading={create.isPending}>Kirim komplain</Button><Button variant="ghost" onClick={() => setOpen(false)}>Batal</Button></div>
        </form>
      )}
      {data.complaints.length === 0 && !open && <p className="text-sm text-steel">Belum ada komplain untuk pesanan ini.</p>}
      {data.complaints.map((c) => (
        <div key={c.id} className="space-y-2 rounded-ctl border border-silver p-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{COMPLAINT_CATEGORY[c.category] ?? c.category}</p><Badge tone={c.status === 'selesai' ? 'ok' : c.status === 'ditolak' ? 'bad' : 'warn'}>{c.status}</Badge></div>
          <ul className="space-y-1.5">{c.messages.map((m, i) => <li key={i} className={cx('max-w-[90%] rounded-ctl px-3 py-2 text-sm', m.author === 'admin' ? 'bg-navy text-white' : 'bg-paper')}><span className="block text-xs opacity-70">{m.author === 'admin' ? 'Admin' : 'Anda'}, {dateTime(m.at)}</span>{m.body}</li>)}</ul>
          {c.resolution_note && <Notice tone="ok" title="Keputusan">{c.resolution_note}</Notice>}
          {c.status !== 'ditolak' && (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const b = (reply[c.id] ?? '').trim(); if (b.length >= 2) send.mutate({ id: c.id, body: b }) }}>
              <Input aria-label="Balas komplain" placeholder="Tulis balasan" value={reply[c.id] ?? ''} onChange={(e) => setReply((r) => ({ ...r, [c.id]: e.target.value }))} />
              <Button type="submit" variant="secondary" loading={send.isPending}>Kirim</Button>
            </form>)}
        </div>
      ))}
    </section>
  )
}

export default function Tracking() {
  const { token = '' } = useParams()
  const loc = useLocation()
  const toast = useToast()
  const q = useQuery({ queryKey: ['track', token], queryFn: () => rpc<Track | null>('track_order', { p_token: token }), refetchInterval: 30_000, retry: 1 })
  const [busyInv, setBusyInv] = useState<string | null>(null)
  const d = q.data
  useEffect(() => { if (d) saveOrder({ order_no: d.order.order_no, token, at: d.order.created_at }) }, [d, token])

  if (q.isLoading) return <div className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40 w-full" /><Skeleton className="h-60 w-full" /></div>
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  if (!d) return <ErrorState message="Pesanan tidak ditemukan. Periksa kembali tautan pelacakan Anda." />

  const o = d.order
  const cancelled = o.status === 'dibatalkan'
  const st = ORDER_STATUS[o.status] ?? { label: o.status, tone: 'neutral' as const }
  const target = o.pay_mode === 'dp' && Number(o.paid_total) < Number(o.dp_amount) ? Number(o.dp_amount) : Number(o.total)
  const pendingProduct = d.payments.filter((p) => p.kind === 'product' && p.status === 'menunggu_verifikasi').reduce((s, p) => s + Number(p.amount), 0)
  const owedProduct = Math.max(target - Number(o.paid_total) - pendingProduct, 0)
  const pendingShip = d.payments.filter((p) => p.kind === 'shipping' && p.status === 'menunggu_verifikasi').reduce((s, p) => s + Number(p.amount), 0)
  const owedShip = Math.max(Number(o.shipping_total) - Number(o.shipping_paid) - pendingShip, 0)
  const showPay = !cancelled && owedProduct > 0 && ['belum_dibayar', 'dibayar_sebagian', 'ditolak', 'menunggu_verifikasi'].includes(o.payment_status)
  const showShipPay = !cancelled && Number(o.shipping_total) > 0 && owedShip > 0 && ['belum_dibayar', 'dibayar_sebagian'].includes(o.shipping_payment_status)
  const reached = new Set(d.history.map((h) => h.status))
  const flow = ORDER_FLOW.filter((s) => o.delivery_method === 'pickup' ? !['menunggu_pembayaran_pengiriman', 'dalam_pengiriman'].includes(s) || reached.has(s) : true)
  const sp = d.payments.length ? PAYMENT_STATUS[o.payment_status] : PAYMENT_STATUS.belum_dibayar

  async function invoice(type: 'product' | 'shipping') {
    setBusyInv(type)
    try {
      const inv = await rpc<any>('get_invoice', { p_token: token, p_type: type })
      if (!inv) throw new Error('Invoice belum diterbitkan.')
      await buildInvoicePdf(inv)
    } catch (e) { toast.push('bad', (e as Error).message) } finally { setBusyInv(null) }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {(loc.state as { created?: boolean } | null)?.created && <Notice tone="ok" title="Pesanan berhasil dibuat">Simpan tautan halaman ini untuk melacak pesanan. Lakukan pembayaran di bawah agar pesanan diproses.</Notice>}
      <div>
        <p className="text-sm text-steel">Nomor pesanan</p>
        <h1 className="text-2xl tabular-nums">{o.order_no}</h1>
        <div className="mt-2 flex flex-wrap gap-2"><Badge tone={st.tone}>{st.label}</Badge><Badge tone={PAYMENT_STATUS[o.payment_status]?.tone ?? 'neutral'}>{(PAYMENT_STATUS[o.payment_status] ?? sp).label}</Badge></div>
        {cancelled && o.cancelled_reason && <p className="mt-2 text-sm text-slate2">Alasan pembatalan: {o.cancelled_reason}</p>}
      </div>

      {!cancelled && (
        <section aria-labelledby="progres" className="rounded-card border border-silver bg-white p-4">
          <h2 id="progres" className="mb-3 text-lg">Progres pesanan</h2>
          <ol className="space-y-2">{flow.map((s) => {
            const done = reached.has(s); const cur = o.status === s
            const at = d.history.filter((h) => h.status === s).pop()?.at
            return (
              <li key={s} aria-current={cur ? 'step' : undefined} className={cx('flex items-start gap-3 text-sm', !done && !cur && 'text-steel')}>
                {done || cur ? <CheckCircle2 className={cx('mt-0.5 h-5 w-5 shrink-0', cur ? 'text-honey-deep' : 'text-ok')} aria-hidden /> : <Circle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />}
                <span><span className={cx('font-medium', cur && 'text-midnight')}>{ORDER_STATUS[s]?.label}</span>{done && at && <span className="block text-xs text-steel">{dateTime(at)}</span>}{cur && <span className="sr-only"> (tahap saat ini)</span>}</span>
              </li>)
          })}</ol>
        </section>
      )}

      {showPay && <PayBox token={token} kind="product" owed={owedProduct} pm={d.payment_method} pending={pendingProduct} />}
      {!showPay && pendingProduct > 0 && <Notice tone="info" title="Menunggu verifikasi">Bukti pembayaran {rupiah(pendingProduct)} sedang diperiksa admin.</Notice>}
      {showShipPay && <PayBox token={token} kind="shipping" owed={owedShip} pm={d.shipping_payment_method ?? d.payment_method} pending={pendingShip} />}

      <section className="rounded-card border border-silver bg-white p-4" aria-labelledby="rincian">
        <h2 id="rincian" className="mb-3 text-lg">Rincian pesanan</h2>
        <ul className="divide-y divide-silver text-sm">{d.items.map((i, k) => <li key={k} className="flex justify-between gap-3 py-2"><span>{i.product_name}{i.variant_name && i.variant_name !== i.product_name ? ` (${i.variant_name})` : ''}<span className="block text-xs text-steel tabular-nums">{i.qty} x {rupiah(Number(i.unit_price) - Number(i.discount) / i.qty)}</span></span><span className="tabular-nums">{rupiah(i.subtotal)}</span></li>)}</ul>
        <dl className="mt-3 space-y-1 border-t border-silver pt-3 text-sm">
          <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{rupiah(o.subtotal)}</dd></div>
          {Number(o.order_discount) > 0 && <div className="flex justify-between"><dt>Potongan pesanan</dt><dd className="tabular-nums">-{rupiah(o.order_discount)}</dd></div>}
          {Number(o.adjustment_amount) !== 0 && <div className="flex justify-between"><dt>Penyesuaian</dt><dd className="tabular-nums">{rupiah(o.adjustment_amount)}</dd></div>}
          {Number(o.payment_fee) > 0 && <div className="flex justify-between"><dt>Biaya tambahan pembayaran</dt><dd className="tabular-nums">{rupiah(o.payment_fee)}</dd></div>}
          <div className="flex justify-between text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{rupiah(o.total)}</dd></div>
          <div className="flex justify-between"><dt>Sudah dibayar</dt><dd className="tabular-nums">{rupiah(o.paid_total)}</dd></div>
          <div className="flex justify-between font-medium"><dt>Sisa</dt><dd className="tabular-nums">{rupiah(Math.max(Number(o.total) - Number(o.paid_total), 0))}</dd></div>
          {Number(o.shipping_total) > 0 && <div className="flex justify-between border-t border-silver pt-2"><dt>Ongkos kirim (ditagih terpisah)</dt><dd className="tabular-nums">{rupiah(o.shipping_total)}</dd></div>}
        </dl>
        <p className="mt-2 text-xs text-steel">Harga belum termasuk ongkos kirim.</p>
      </section>

      {d.payments.length > 0 && (
        <section className="rounded-card border border-silver bg-white p-4" aria-labelledby="riwayat-bayar">
          <h2 id="riwayat-bayar" className="mb-2 text-lg">Riwayat pembayaran</h2>
          <ul className="divide-y divide-silver text-sm">{d.payments.map((p, i) => <li key={i} className="flex items-start justify-between gap-3 py-2"><span>{p.kind === 'shipping' ? 'Ongkos kirim' : 'Pesanan'}<span className="block text-xs text-steel">{dateTime(p.paid_at)}</span>{p.reject_note && <span className="block text-xs text-bad">Ditolak: {p.reject_note}</span>}</span><span className="text-right"><span className="block tabular-nums">{rupiah(p.amount)}</span><Badge tone={PAYMENT_STATUS[p.status]?.tone ?? 'neutral'}>{PAYMENT_STATUS[p.status]?.label ?? p.status}</Badge></span></li>)}</ul>
        </section>
      )}

      {d.shipment && (
        <section className="rounded-card border border-silver bg-white p-4" aria-labelledby="kirim">
          <h2 id="kirim" className="mb-2 text-lg">{d.shipment.method === 'pickup' ? 'Pengambilan' : 'Pengiriman'}</h2>
          <p className="text-sm"><Badge tone="info">{SHIPMENT_STATUS[d.shipment.status] ?? d.shipment.status}</Badge></p>
          {d.shipment.courier && <p className="mt-2 text-sm">Kurir: {d.shipment.courier}{d.shipment.tracking_no && <span className="tabular-nums">, resi {d.shipment.tracking_no}</span>}</p>}
          {d.shipment.packing_photos.length > 0 && <div className="mt-3"><p className="mb-1 text-sm font-medium">Foto packing</p><ul className="grid grid-cols-3 gap-2">{d.shipment.packing_photos.map((p) => <li key={p}><a href={publicUrl(p, 'packing-photos') ?? '#'} target="_blank" rel="noreferrer"><img src={publicUrl(p, 'packing-photos') ?? ''} alt="Foto packing pesanan" width={200} height={200} loading="lazy" className="aspect-square w-full rounded-ctl border border-silver object-cover" /></a></li>)}</ul></div>}
        </section>
      )}

      {d.invoices.length > 0 && (
        <section className="rounded-card border border-silver bg-white p-4" aria-labelledby="inv">
          <h2 id="inv" className="mb-2 text-lg">Invoice</h2>
          <div className="flex flex-wrap gap-2">{d.invoices.map((i) => <Button key={i.type} variant="secondary" icon={<FileText className="h-4 w-4" />} loading={busyInv === i.type} onClick={() => invoice(i.type)}>{i.type === 'shipping' ? 'Invoice pengiriman' : 'Invoice pesanan'} {i.invoice_no}</Button>)}</div>
        </section>
      )}

      <Complaints token={token} data={d} />
      <p className="text-center text-sm text-steel"><Link className="underline underline-offset-2" to="/katalog">Kembali ke katalog</Link></p>
    </div>
  )
}
