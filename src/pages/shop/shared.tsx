import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { rpc } from '@/lib/api'
import { publicUrl } from '@/lib/supabase'
import { useSite, type Announcement } from '@/lib/site'
import { rupiah } from '@/lib/format'
import { Notice } from '@/components/ui'

export interface PVariant { id: string; name: string; price: number; is_available: boolean; track_stock: boolean; stock: number | null }
export interface PProduct {
  id: string; name: string; slug: string; short_description: string | null; description: string | null; category_id: string | null; unit: string
  weight_grams: number; is_featured: boolean; is_available: boolean; base_price: number
  images: { path: string; alt: string | null; is_primary: boolean }[]
  variants: PVariant[]
  tiers: { variant_id: string | null; min_qty: number; unit_price: number }[]
  promos: { name: string; kind: 'percent' | 'nominal' | 'fixed_price'; value: number; min_qty: number; ends_at: string | null }[]
}
export interface Catalog { categories: { id: string; name: string; slug: string; description: string | null; image_path: string | null }[]; products: PProduct[] }

export const useCatalog = () => useQuery({ queryKey: ['public_catalog'], queryFn: () => rpc<Catalog>('public_catalog'), staleTime: 60_000 })

export const imageOf = (p: PProduct) => publicUrl(p.images[0]?.path)
export const minPrice = (p: PProduct) => {
  const prices = p.variants.filter((v) => v.is_available).map((v) => Number(v.price))
  const tiers = p.tiers.map((t) => Number(t.unit_price))
  return prices.length ? Math.min(...prices) : Number(p.base_price) || (tiers.length ? Math.min(...tiers) : 0)
}
export const soldOut = (p: PProduct) => !p.is_available || p.variants.every((v) => !v.is_available || (v.track_stock && (v.stock ?? 0) <= 0))

export function PriceTag({ value, from }: { value: number; from?: boolean }) {
  return <span className="tabular-nums">{from && <span className="mr-1 text-xs font-normal text-steel">mulai</span>}<span className="font-semibold">{rupiah(value)}</span></span>
}

export function Announcements({ placement }: { placement: Announcement['placement'] }) {
  const { data } = useSite()
  const list = (data?.announcements ?? []).filter((a) => a.placement === 'semua' || a.placement === placement)
  if (!list.length) return null
  return <div className="mb-5 space-y-2">{list.map((a) => <Notice key={a.id} tone="info" title={a.title}>{a.body}</Notice>)}</div>
}

export function ClosedNotice() {
  const { data } = useSite()
  const w = data?.settings.website
  if (!w || w.status !== 'ditutup') return null
  return (
    <div className="mb-5"><Notice tone="warn" title={w.closed_title}>
      {w.closed_message}{w.reopen_estimate && <span className="mt-1 block">Perkiraan dibuka kembali: {w.reopen_estimate}</span>}
      <span className="mt-1 block"><Link className="underline underline-offset-2" to="/pesanan">Lacak pesanan yang sudah ada</Link></span>
    </Notice></div>
  )
}
export const isClosed = (s: ReturnType<typeof useSite>['data']) => s?.settings.website?.status === 'ditutup'

export interface QuoteLine { variant_id: string; product_id: string; product_name: string; variant_name: string; unit: string; qty: number; base_price: number; unit_price: number; discount_unit: number; discount: number; subtotal: number; price_rule: string; promo_name: string }
export interface Quote {
  lines: QuoteLine[]; subtotal: number; line_discount_total: number; order_discount: number; order_promos: { name: string; discount: number }[]
  items_total: number; payment_fee: number; total: number; pay_mode: 'full' | 'dp'; dp_amount: number; dp_percent: number; dp_min: number; customer_group: string
  payment_method: { id: string; name: string; fee_type: string; fee_value: number } | null
}
export function useQuote(items: { variant_id: string; qty: number }[], opts: { phone?: string | null; paymentMethodId?: string | null; payMode?: 'full' | 'dp' } = {}) {
  const key = JSON.stringify([items, opts.phone ?? null, opts.paymentMethodId ?? null, opts.payMode ?? 'full'])
  return useQuery({
    queryKey: ['quote', key], enabled: items.length > 0, staleTime: 5_000, retry: false, placeholderData: (prev) => prev,
    queryFn: () => rpc<Quote>('calc_quote', { p_items: items, p_phone: opts.phone || null, p_payment_method_id: opts.paymentMethodId || null, p_pay_mode: opts.payMode ?? 'full' }),
  })
}
