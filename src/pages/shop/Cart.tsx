import { Link } from 'react-router-dom'
import { Minus, Plus, Trash2 } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { useSite, FALLBACK } from '@/lib/site'
import { publicUrl } from '@/lib/supabase'
import { PRICE_RULE, rupiah } from '@/lib/format'
import { Button, EmptyState, IconButton, Notice, NumberInput, Select } from '@/components/ui'
import { Announcements, ClosedNotice, isClosed, useCatalog, useQuote } from './shared'

export default function Cart() {
  const cart = useCart()
  const { data: site } = useSite()
  const catalog = useCatalog()
  const quote = useQuote(cart.lines.map((l) => ({ variant_id: l.variant_id, qty: l.qty })))
  const q = quote.data

  if (cart.lines.length === 0) return <EmptyState image={FALLBACK.mascot} title="Keranjang masih kosong" message="Pilih produk dari katalog, lalu masukkan ke keranjang." action={<Link to="/katalog" className="inline-flex min-h-[44px] items-center rounded-ctl bg-navy px-4 font-medium text-white">Lihat katalog</Link>} />

  return (
    <div>
      <h1 className="mb-4 text-2xl">Keranjang</h1>
      <ClosedNotice />
      <Announcements placement="keranjang" />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <ul className="divide-y divide-silver rounded-card border border-silver bg-white">
          {cart.lines.map((l) => {
            const ql = q?.lines.find((x) => x.variant_id === l.variant_id)
            const product = catalog.data?.products.find((p) => p.id === l.product_id)
            return (
              <li key={l.variant_id} className="flex gap-3 p-3 sm:p-4">
                <img src={publicUrl(l.image) ?? FALLBACK.mascot} alt="" width={80} height={80} className="h-20 w-20 shrink-0 rounded-ctl border border-silver bg-paper object-cover" />
                <div className="min-w-0 flex-1">
                  <Link to={`/produk/${l.slug}`} className="font-semibold leading-snug underline-offset-2 hover:underline">{l.name}</Link>
                  {product && product.variants.length > 1
                    ? <Select aria-label={`Varian ${l.name}`} className="mt-1 max-w-[220px]" value={l.variant_id} onChange={(e) => {
                        const v = product.variants.find((x) => x.id === e.target.value)
                        if (v) cart.replace(l.variant_id, { ...l, variant_id: v.id, variant_name: v.name })
                      }}>{product.variants.map((v) => <option key={v.id} value={v.id} disabled={!v.is_available}>{v.name}{v.is_available ? '' : ' (habis)'}</option>)}</Select>
                    : <p className="text-sm text-steel">{l.variant_name}</p>}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <IconButton label={`Kurangi ${l.name}`} className="border border-cool" disabled={l.qty <= 1} onClick={() => cart.setQty(l.variant_id, l.qty - 1)}><Minus className="h-4 w-4" /></IconButton>
                      <NumberInput aria-label={`Jumlah ${l.name}`} value={l.qty} onChange={(n) => cart.setQty(l.variant_id, n ?? 1)} className="w-16 text-center" />
                      <IconButton label={`Tambah ${l.name}`} className="border border-cool" onClick={() => cart.setQty(l.variant_id, l.qty + 1)}><Plus className="h-4 w-4" /></IconButton>
                      <IconButton label={`Hapus ${l.name}`} onClick={() => cart.remove(l.variant_id)}><Trash2 className="h-4 w-4 text-bad" /></IconButton>
                    </div>
                    {ql && (
                      <p className="text-right text-sm">
                        <span className="block tabular-nums text-steel">{ql.qty} x {rupiah(ql.unit_price - ql.discount_unit)}</span>
                        <span className="block font-semibold tabular-nums">{rupiah(ql.subtotal)}</span>
                        {(ql.discount_unit > 0 || ql.price_rule !== 'harga_dasar') && <span className="block text-xs text-honey-deep">{[PRICE_RULE[ql.price_rule], ql.promo_name].filter(Boolean).join(', ')}</span>}
                      </p>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>

        <aside className="h-fit rounded-card border border-silver bg-white p-4">
          <h2 className="mb-3 text-lg">Ringkasan</h2>
          {quote.isError && <div className="mb-3"><Notice tone="bad" title="Keranjang perlu diperbaiki">{(quote.error as Error).message} Hapus atau ganti produk yang bermasalah.</Notice></div>}
          {q ? (
            <dl className="space-y-1.5 text-sm">
              <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{rupiah(q.subtotal)}</dd></div>
              {q.order_discount > 0 && <div className="flex justify-between text-ok"><dt>Potongan pesanan</dt><dd className="tabular-nums">-{rupiah(q.order_discount)}</dd></div>}
              <div className="flex justify-between border-t border-silver pt-2 text-base font-semibold"><dt>Total produk</dt><dd className="tabular-nums">{rupiah(q.items_total)}</dd></div>
              <p className="pt-1 text-xs text-steel">Harga belum termasuk ongkos kirim. Biaya tambahan pembayaran, jika ada, dihitung di langkah berikutnya.</p>
            </dl>
          ) : quote.isLoading ? <p role="status" className="text-sm text-steel">Menghitung harga</p> : null}
          <Link to="/checkout" aria-disabled={isClosed(site) || quote.isError} onClick={(e) => { if (isClosed(site) || quote.isError) e.preventDefault() }}
            className="mt-4 flex min-h-[44px] items-center justify-center rounded-ctl bg-honey px-4 font-semibold text-midnight aria-disabled:bg-silver aria-disabled:text-steel">
            {isClosed(site) ? 'Pemesanan ditutup' : 'Lanjut ke checkout'}</Link>
          <Button variant="ghost" className="mt-2 w-full" onClick={() => cart.clear()}>Kosongkan keranjang</Button>
        </aside>
      </div>
    </div>
  )
}
