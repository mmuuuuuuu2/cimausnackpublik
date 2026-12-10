import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { Button, Field, Input, NumberInput, Select, useToast } from '@/components/ui'
import { rpc, run, supabase, useAction, useTable } from '@/lib/hooks'
import { signedUrl } from '@/lib/supabase'
import { buildInvoicePdf } from '@/lib/invoicePdf'
import { friendlyError, type Row } from '@/lib/api'
import { todayJakarta } from '@/lib/format'

export const usePaymentMethods = () => useTable('payment_methods', { select: 'id,name,kind,is_active,show_to_customer', order: 'sort_order' })

export function ProofLink({ bucket = 'payment-proofs', path, label = 'Lihat bukti' }: { bucket?: 'payment-proofs' | 'complaint-files' | 'documents'; path: string | null | undefined; label?: string }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  if (!path) return <span className="text-steel">Tanpa bukti</span>
  return (
    <Button size="sm" variant="secondary" loading={busy} icon={<ExternalLink className="h-3.5 w-3.5" />} onClick={async () => {
      setBusy(true)
      try { const u = await signedUrl(bucket, path); if (!u) throw new Error('Berkas tidak dapat dibuka. Mungkin sudah dihapus.'); window.open(u, '_blank', 'noopener') }
      catch (e) { toast.push('bad', friendlyError(e)) } finally { setBusy(false) }
    }}>{label}</Button>
  )
}

/** Catat pembayaran yang diterima di luar website (tunai, transfer langsung). Langsung berstatus terverifikasi. */
export function RecordPaymentForm({ order, onDone }: { order: Row; onDone: () => void }) {
  const methods = usePaymentMethods()
  const prodLeft = Math.max(Number(order.total) - Number(order.paid_total), 0)
  const shipLeft = Math.max(Number(order.shipping_total) - Number(order.shipping_paid), 0)
  const [kind, setKind] = useState<'product' | 'shipping'>(prodLeft > 0 ? 'product' : 'shipping')
  const [amount, setAmount] = useState<number | null>(prodLeft > 0 ? prodLeft : shipLeft || null)
  const [method, setMethod] = useState('')
  const [date, setDate] = useState(todayJakarta())
  const [note, setNote] = useState('')
  const act = useAction(async () => {
    if (!amount || amount <= 0) throw new Error('Isi jumlah pembayaran.')
    await rpc('record_payment', { p_order: order.id, p_kind: kind, p_amount: amount, p_method: method || null, p_paid_at: new Date(`${date}T12:00:00+07:00`).toISOString(), p_note: note || null })
  }, { success: 'Pembayaran dicatat', invalidate: [['order'], ['crud', 'orders'], ['tx']], onDone })
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); act.mutate() }}>
      <Field label="Untuk" htmlFor="rp-k"><Select id="rp-k" value={kind} onChange={(e) => { const k = e.target.value as 'product' | 'shipping'; setKind(k); setAmount(k === 'product' ? prodLeft : shipLeft) }}><option value="product">Pesanan (sisa Rp {prodLeft.toLocaleString('id-ID')})</option><option value="shipping">Ongkos kirim (sisa Rp {shipLeft.toLocaleString('id-ID')})</option></Select></Field>
      <Field label="Jumlah diterima" htmlFor="rp-a"><NumberInput id="rp-a" value={amount} onChange={setAmount} /></Field>
      <Field label="Metode" htmlFor="rp-m"><Select id="rp-m" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Tidak dicatat</option>{methods.data?.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}</Select></Field>
      <Field label="Tanggal diterima" htmlFor="rp-d"><Input id="rp-d" type="date" value={date} max={todayJakarta()} onChange={(e) => setDate(e.target.value)} /></Field>
      <Field className="sm:col-span-2" label="Catatan" htmlFor="rp-n"><Input id="rp-n" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="sm:col-span-2"><Button type="submit" loading={act.isPending}>Catat pembayaran</Button></div>
    </form>
  )
}

/** Membuat PDF invoice dari baris tabel invoices (snapshot saat terbit) dan status pembayaran terbaru. */
export async function downloadInvoice(inv: Row, order: Row) {
  await buildInvoicePdf({
    invoice_no: inv.invoice_no, type: inv.type, issued_at: inv.issued_at, snapshot: inv.snapshot,
    live: { paid_total: Number(order.paid_total), remaining: Math.max(Number(order.total) - Number(order.paid_total), 0), payment_status: order.payment_status,
      shipping_paid: Number(order.shipping_paid), shipping_remaining: Math.max(Number(order.shipping_total) - Number(order.shipping_paid), 0), shipping_payment_status: order.shipping_payment_status },
  })
}
export { run, supabase }
