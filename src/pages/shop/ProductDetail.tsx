import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Minus, Plus } from 'lucide-react'
import { rpc } from '@/lib/api'
import { publicUrl } from '@/lib/supabase'
import { useCart } from '@/lib/cart'
import { useSite, FALLBACK } from '@/lib/site'
import { PRICE_RULE, rupiah } from '@/lib/format'
import { Button, cx, ErrorState, IconButton, Notice, NumberInput, Skeleton, useToast } from '@/components/ui'
import { Announcements, ClosedNotice, isClosed, useQuote, type PProduct } from './shared'

export default function ProductDetail() {
  const { slug = '' } = useParams()
  const { data: site } = useSite()
  const cart = useCart()
  const toast = useToast()
  const q = useQuery({ queryKey: ['public_product', slug], queryFn: () => rpc<PProduct | null>('public_product', { p_slug: slug }) })
  const p = q.data
  const [vid, setVid] = useState<string>('')
  const [qty, setQty] = useState(1)
  const [img, setImg] = useState(0)

  useEffect(() => { if (p) { document.title = `${p.name} | CIMAU SNACK`; setVid((c) => c || (p.variants.find((v) => v.is_available) ?? p.variants[0])?.id || '') } }, [p])
  const variant = p?.variants.find((v) => v.id === vid)
  const quote = useQuote(variant && qty > 0 ? [{ variant_id: variant.id, qty }] : [])
  const line = quote.data?.lines[0]
  const maxStock = variant?.track_stock ? Math.max(variant.stock ?? 0, 0) : null
  const canBuy = Boolean(variant?.is_available) && !(maxStock !== null && maxStock < qty) && qty >= 1

  if (q.isLoading) return <div className="grid gap-6 md:grid-cols-2"><Skeleton className="aspect-square w-full" /><div className="space-y-3"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-6 w-1/3" /><Skeleton className="h-24 w-full" /></div></div>
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  if (!p) return <ErrorState message="Produk ini tidak ditemukan atau sudah tidak dijual." />

  const tiers = p.tiers.filter((t) => !t.variant_id || t.variant_id === vid)
  const imgs = p.images.length ? p.images : []
  const add = () => {
    if (!variant) return
    cart.add({ variant_id: variant.id, product_id: p.id, slug: p.slug, name: p.name, variant_name: variant.name, image: imgs[0]?.path ?? null, qty })
    toast.push('ok', `${p.name} ditambahkan ke keranjang`)
  }

  return (
    <div>
      <nav aria-label="Navigasi halaman" className="mb-4 text-sm text-steel"><Link className="underline underline-offset-2" to="/katalog">Katalog</Link> / <span className="text-midnight">{p.name}</span></nav>
      <ClosedNotice />
      <Announcements placement="produk" />
      <div className="grid gap-6 md:grid-cols-2 md:gap-10">
        <div>
          <div className="aspect-square overflow-hidden rounded-card border border-silver bg-paper">
            {imgs[img] ? <img src={publicUrl(imgs[img].path) ?? ''} alt={imgs[img].alt || p.name} width={800} height={800} fetchPriority="high" className="h-full w-full object-cover" />
              : <img src={FALLBACK.mascot} alt="" width={400} height={400} className="mx-auto h-full w-3/5 object-contain opacity-60" />}
          </div>
          {imgs.length > 1 && <ul className="scroll-x mt-3 flex gap-2">{imgs.map((im, i) => (
            <li key={im.path}><button type="button" aria-label={`Foto ${i + 1}`} aria-pressed={i === img} onClick={() => setImg(i)} className={cx('h-16 w-16 overflow-hidden rounded-ctl border-2', i === img ? 'border-honey' : 'border-silver')}>
              <img src={publicUrl(im.path) ?? ''} alt="" width={64} height={64} loading="lazy" className="h-full w-full object-cover" /></button></li>))}</ul>}
        </div>

        <div className="space-y-5">
          <div><h1 className="text-2xl sm:text-3xl">{p.name}</h1>{p.short_description && <p className="mt-2 text-slate2">{p.short_description}</p>}</div>

          <div className="stitch rounded-card p-4">
            <p className="text-sm text-steel">Harga per {p.unit}</p>
            <p className="text-3xl font-semibold tabular-nums">{rupiah(line ? line.unit_price - line.discount_unit : variant?.price ?? p.base_price)}</p>
            {line && (line.discount_unit > 0 || line.price_rule !== 'harga_dasar') && (
              <p className="mt-1 text-sm text-slate2">
                {line.discount_unit > 0 && <span className="mr-2 tabular-nums line-through">{rupiah(line.unit_price)}</span>}
                {PRICE_RULE[line.price_rule] ?? ''}{line.promo_name ? `, ${line.promo_name}` : ''}
              </p>
            )}
            <p className="mt-1 text-xs text-steel">Harga belum termasuk ongkos kirim.</p>
          </div>

          {p.variants.length > 1 && (
            <fieldset><legend className="label">Pilih varian</legend>
              <div className="flex flex-wrap gap-2">{p.variants.map((v) => (
                <button key={v.id} type="button" disabled={!v.is_available} aria-pressed={v.id === vid} onClick={() => setVid(v.id)}
                  className={cx('min-h-[44px] rounded-ctl border px-4 text-sm font-medium disabled:line-through', v.id === vid ? 'border-navy bg-navy text-white' : 'border-cool bg-white hover:border-navy disabled:bg-paper disabled:text-steel')}>
                  {v.name}<span className="ml-2 tabular-nums opacity-80">{rupiah(v.price)}</span></button>))}</div>
            </fieldset>
          )}

          {tiers.length > 0 && (
            <div>
              <h2 className="mb-1 text-base">Harga lebih hemat untuk jumlah banyak</h2>
              <table className="w-full max-w-sm text-sm"><caption className="sr-only">Harga per jumlah</caption>
                <thead className="text-left text-steel"><tr><th scope="col" className="py-1 font-medium">Jumlah</th><th scope="col" className="py-1 text-right font-medium">Harga per {p.unit}</th></tr></thead>
                <tbody className="divide-y divide-silver">{tiers.map((t) => <tr key={t.min_qty + (t.variant_id ?? '')}><td className="py-1.5">{t.min_qty} atau lebih</td><td className="py-1.5 text-right tabular-nums">{rupiah(t.unit_price)}</td></tr>)}</tbody></table>
            </div>
          )}
          {p.promos.length > 0 && <ul className="space-y-1 text-sm">{p.promos.map((pr) => <li key={pr.name} className="font-medium text-honey-deep">{pr.name}{pr.min_qty > 1 ? ` (minimal ${pr.min_qty})` : ''}</li>)}</ul>}

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="label" htmlFor="qty">Jumlah</label>
              <div className="flex items-center gap-1">
                <IconButton label="Kurangi jumlah" className="border border-cool" disabled={qty <= 1} onClick={() => setQty((n) => Math.max(1, n - 1))}><Minus className="h-4 w-4" /></IconButton>
                <NumberInput id="qty" value={qty} onChange={(n) => setQty(Math.max(1, Math.min(n ?? 1, 9999)))} className="w-20 text-center" />
                <IconButton label="Tambah jumlah" className="border border-cool" onClick={() => setQty((n) => Math.min(9999, n + 1))}><Plus className="h-4 w-4" /></IconButton>
              </div>
            </div>
            {line && <p className="pb-2 text-sm text-slate2">Subtotal <span className="text-base font-semibold text-midnight tabular-nums">{rupiah(line.subtotal)}</span></p>}
          </div>
          {maxStock !== null && <p className="text-sm text-steel">Stok tersedia: {maxStock}</p>}
          {quote.isError && <Notice tone="bad">{(quote.error as Error).message}</Notice>}
          <Button variant="accent" className="w-full sm:w-auto" disabled={!canBuy || isClosed(site) || quote.isError} onClick={add}>
            {!variant?.is_available ? 'Stok habis' : isClosed(site) ? 'Pemesanan ditutup' : 'Masukkan ke keranjang'}</Button>
          {p.description && <div className="border-t border-silver pt-4"><h2 className="mb-1 text-base">Deskripsi</h2><p className="whitespace-pre-line text-slate2">{p.description}</p></div>}
        </div>
      </div>
    </div>
  )
}
