import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { rpc } from '@/lib/api'
import { saveOrder, useCart } from '@/lib/cart'
import { feeFor, useSite, FALLBACK } from '@/lib/site'
import { rupiah } from '@/lib/format'
import { Button, cx, EmptyState, Field, Input, Notice, Textarea } from '@/components/ui'
import { ClosedNotice, isClosed, useQuote, Announcements } from './shared'

export default function Checkout() {
  const cart = useCart()
  const nav = useNavigate()
  const { data: site } = useSite()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [delivery, setDelivery] = useState<'kirim' | 'pickup'>('kirim')
  const [address, setAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [pm, setPm] = useState('')
  const [mode, setMode] = useState<'full' | 'dp'>('full')
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const key = useRef(crypto.randomUUID())

  const methods = site?.payment_methods ?? []
  const dpOn = site?.settings.dp_rule?.enabled
  const pickupOn = site?.settings.delivery_public?.pickup_enabled
  const items = cart.lines.map((l) => ({ variant_id: l.variant_id, qty: l.qty }))
  const phoneDigits = phone.replace(/\D/g, '')
  const quote = useQuote(items, { phone: phoneDigits.length >= 9 ? phone : null, paymentMethodId: pm || null, payMode: mode })
  const q = quote.data

  const errors = useMemo(() => ({
    name: name.trim().length < 2 ? 'Isi nama lengkap.' : null,
    phone: phoneDigits.length < 9 || phoneDigits.length > 15 ? 'Isi nomor WhatsApp yang valid, misalnya 0812xxxxxxxx.' : null,
    email: email && !/^\S+@\S+\.\S+$/.test(email) ? 'Format email belum benar.' : null,
    address: delivery === 'kirim' && address.trim().length < 10 ? 'Isi alamat lengkap pengiriman.' : null,
    pm: !pm ? 'Pilih cara pembayaran.' : null,
  }), [name, phoneDigits, email, address, delivery, pm])
  const invalid = Object.values(errors).some(Boolean)

  if (cart.lines.length === 0) return <EmptyState image={FALLBACK.mascot} title="Keranjang masih kosong" message="Tambahkan produk dulu sebelum checkout." action={<Link to="/katalog" className="inline-flex min-h-[44px] items-center rounded-ctl bg-navy px-4 font-medium text-white">Lihat katalog</Link>} />
  if (isClosed(site)) return <div><ClosedNotice /></div>

  async function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (busy || invalid || quote.isError) return
    setBusy(true); setError(null)
    try {
      const res = await rpc<{ order_no: string; track_token: string }>('create_order', { p_payload: {
        idempotency_key: key.current, customer: { name: name.trim(), phone, email: email.trim() || null, address: delivery === 'kirim' ? address.trim() : null },
        delivery_method: delivery, notes: notes.trim() || null, payment_method_id: pm, pay_mode: mode, items,
      } })
      saveOrder({ order_no: res.order_no, token: res.track_token, at: new Date().toISOString() })
      cart.clear()
      nav(`/pesanan/${res.track_token}`, { replace: true, state: { created: true } })
    } catch (err) { setError((err as Error).message); setBusy(false) }
  }

  const show = (k: keyof typeof errors) => (touched ? errors[k] : null)
  return (
    <form onSubmit={submit} noValidate>
      <h1 className="mb-4 text-2xl">Checkout</h1>
      <Announcements placement="checkout" />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section className="space-y-4 rounded-card border border-silver bg-white p-4">
            <h2 className="text-lg">Data pemesan</h2>
            <Field label="Nama lengkap" htmlFor="name" error={show('name')}><Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!show('name')} /></Field>
            <Field label="Nomor WhatsApp" htmlFor="phone" error={show('phone')} hint="Dipakai admin untuk menghubungi Anda soal pesanan."><Input id="phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!show('phone')} /></Field>
            <Field label="Email (opsional)" htmlFor="email" error={show('email')}><Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!show('email')} /></Field>
          </section>

          <section className="space-y-4 rounded-card border border-silver bg-white p-4">
            <h2 className="text-lg">Pengambilan pesanan</h2>
            <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Cara menerima pesanan">
              {([['kirim', 'Dikirim', site?.settings.delivery_public?.shipping_note], ['pickup', 'Ambil sendiri', site?.settings.delivery_public?.pickup_note]] as const).map(([v, label, note]) => {
                const off = v === 'pickup' && !pickupOn
                return (
                  <label key={v} className={cx('flex min-h-[44px] items-start gap-3 rounded-ctl border p-3', delivery === v ? 'border-navy bg-paper' : 'border-cool', off && 'opacity-50')}>
                    <input type="radio" name="delivery" className="mt-1 h-4 w-4 accent-navy" checked={delivery === v} disabled={off} onChange={() => setDelivery(v)} />
                    <span><span className="block font-medium">{label}{off && ' (belum tersedia)'}</span>{note && <span className="block text-xs text-steel">{note}</span>}</span>
                  </label>)
              })}
            </div>
            {delivery === 'kirim' && <Field label="Alamat lengkap" htmlFor="addr" error={show('address')} hint="Ongkos kirim ditagih terpisah dengan invoice pengiriman."><Textarea id="addr" autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} aria-invalid={!!show('address')} /></Field>}
            <Field label="Catatan (opsional)" htmlFor="notes"><Textarea id="notes" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} /></Field>
          </section>

          <section className="space-y-3 rounded-card border border-silver bg-white p-4">
            <h2 className="text-lg">Pembayaran</h2>
            {methods.length === 0 && <Notice tone="warn">Belum ada metode pembayaran yang aktif. Hubungi admin lewat halaman Kontak.</Notice>}
            <div className="grid gap-2" role="radiogroup" aria-label="Cara pembayaran">
              {methods.map((m) => {
                const fee = q ? feeFor(m, q.items_total) : feeFor(m, 0)
                return (
                  <label key={m.id} className={cx('flex min-h-[44px] items-center gap-3 rounded-ctl border p-3', pm === m.id ? 'border-navy bg-paper' : 'border-cool')}>
                    <input type="radio" name="pm" className="h-4 w-4 accent-navy" checked={pm === m.id} onChange={() => setPm(m.id)} />
                    <span className="flex-1 font-medium">{m.name}</span>
                    <span className="text-sm text-steel tabular-nums">{fee > 0 ? `Biaya tambahan ${rupiah(fee)}` : 'Tanpa biaya tambahan'}</span>
                  </label>)
              })}
            </div>
            {show('pm') && <p role="alert" className="text-xs font-medium text-bad">{errors.pm}</p>}
            {dpOn && (
              <fieldset className="pt-2"><legend className="label">Jumlah yang dibayar sekarang</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([['full', 'Bayar lunas'], ['dp', `Bayar DP ${site?.settings.dp_rule?.percent ?? 50}%`]] as const).map(([v, label]) => (
                    <label key={v} className={cx('flex min-h-[44px] items-center gap-3 rounded-ctl border p-3', mode === v ? 'border-navy bg-paper' : 'border-cool')}>
                      <input type="radio" name="mode" className="h-4 w-4 accent-navy" checked={mode === v} onChange={() => setMode(v)} /><span className="font-medium">{label}</span></label>))}
                </div>
              </fieldset>
            )}
          </section>
        </div>

        <aside className="h-fit space-y-3 rounded-card border border-silver bg-white p-4 lg:sticky lg:top-24">
          <h2 className="text-lg">Ringkasan pesanan</h2>
          <ul className="space-y-1 text-sm">{q?.lines.map((l) => <li key={l.variant_id} className="flex justify-between gap-3"><span>{l.product_name}{l.variant_name && l.variant_name !== l.product_name ? ` (${l.variant_name})` : ''} x{l.qty}</span><span className="tabular-nums">{rupiah(l.subtotal)}</span></li>)}</ul>
          {q && (
            <dl className="space-y-1.5 border-t border-silver pt-3 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{rupiah(q.subtotal)}</dd></div>
              {q.order_discount > 0 && <div className="flex justify-between text-ok"><dt>Potongan pesanan</dt><dd className="tabular-nums">-{rupiah(q.order_discount)}</dd></div>}
              {pm && <div className="flex justify-between"><dt>Biaya tambahan pembayaran</dt><dd className="tabular-nums">{rupiah(q.payment_fee)}</dd></div>}
              <div className="flex justify-between border-t border-silver pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{rupiah(q.total)}</dd></div>
              {mode === 'dp' && <div className="flex justify-between font-medium"><dt>Dibayar sekarang (DP)</dt><dd className="tabular-nums">{rupiah(q.dp_amount)}</dd></div>}
              <p className="text-xs text-steel">Harga belum termasuk ongkos kirim.</p>
            </dl>
          )}
          {quote.isError && <Notice tone="bad">{(quote.error as Error).message}</Notice>}
          {error && <Notice tone="bad" title="Pesanan belum dibuat">{error}</Notice>}
          {touched && invalid && <Notice tone="warn">Lengkapi isian yang ditandai sebelum membuat pesanan.</Notice>}
          <Button type="submit" variant="accent" className="w-full" loading={busy} disabled={quote.isError || quote.isLoading}>Buat pesanan</Button>
          <p className="text-xs text-steel">Pesanan dibuat setelah server mengonfirmasi. Anda lalu diarahkan ke halaman pembayaran dan pelacakan.</p>
        </aside>
      </div>
    </form>
  )
}
