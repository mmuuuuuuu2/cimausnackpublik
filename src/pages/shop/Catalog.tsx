import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useSite, FALLBACK } from '@/lib/site'
import { publicUrl } from '@/lib/supabase'
import { cx, EmptyState, ErrorState, Input, Skeleton } from '@/components/ui'
import { Announcements, ClosedNotice, imageOf, minPrice, PriceTag, soldOut, useCatalog, type PProduct } from './shared'

function Card({ p, first }: { p: PProduct; first?: boolean }) {
  const img = imageOf(p)
  const out = soldOut(p)
  return (
    <li>
      <Link to={`/produk/${p.slug}`} className="group block overflow-hidden rounded-card border border-silver bg-white transition-colors hover:border-steel">
        <div className="relative aspect-square bg-paper">
          {img ? <img src={img} alt={p.images[0]?.alt || p.name} width={400} height={400} loading={first ? 'eager' : 'lazy'} className={cx('h-full w-full object-cover', out && 'opacity-60')} />
            : <img src={FALLBACK.mascot} alt="" width={200} height={200} className="mx-auto h-full w-3/5 object-contain opacity-60" />}
          {out && <span className="absolute left-2 top-2 rounded-md bg-midnight px-2 py-0.5 text-xs font-semibold text-white">Habis</span>}
        </div>
        <div className="p-3">
          <h3 className="line-clamp-2 min-h-[2.5rem] text-[15px] font-semibold leading-snug">{p.name}</h3>
          <p className="mt-1 text-sm"><PriceTag value={minPrice(p)} from={p.variants.length > 1 || p.tiers.length > 0} /></p>
          {p.promos.length > 0 && <p className="mt-1 text-xs font-medium text-honey-deep">{p.promos[0].name}</p>}
        </div>
      </Link>
    </li>
  )
}

export default function Catalog() {
  const { data: site } = useSite()
  const cat = useCatalog()
  const [q, setQ] = useState('')
  const [cid, setCid] = useState<string>('all')

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (cat.data?.products ?? []).filter((p) => (cid === 'all' || p.category_id === cid) && (!s || p.name.toLowerCase().includes(s) || (p.short_description ?? '').toLowerCase().includes(s)))
  }, [cat.data, q, cid])
  const featured = (cat.data?.products ?? []).filter((p) => p.is_featured && !soldOut(p)).slice(0, 4)
  const banner = site?.banners[0]
  const desktop = publicUrl(banner?.desktop_path) ?? FALLBACK.hero
  const mobile = publicUrl(banner?.mobile_path) ?? (banner?.desktop_path ? desktop : FALLBACK.heroMobile)

  return (
    <div className="space-y-6">
      <section aria-label="Banner" className="relative overflow-hidden rounded-card border border-silver bg-navy">
        <picture>
          <source media="(min-width: 640px)" srcSet={desktop} />
          <img src={mobile} alt={banner?.title ?? 'CIMAU SNACK, cicipi ini mau lagi'} width={1600} height={640} fetchPriority="high" className="aspect-[16/10] w-full object-cover sm:aspect-[5/2]" />
        </picture>
        {(banner?.title || banner?.subtitle || banner?.button_label) && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-midnight/90 to-transparent p-4 pt-16 text-white sm:p-6">
            {banner.title && <h1 className="text-xl text-white sm:text-3xl">{banner.title}</h1>}
            {banner.subtitle && <p className="mt-1 max-w-md text-sm text-silver">{banner.subtitle}</p>}
            {banner.button_label && banner.button_link && (banner.button_link.startsWith('/')
              ? <Link to={banner.button_link} className="mt-3 inline-flex min-h-[44px] items-center rounded-ctl bg-honey px-4 font-semibold text-midnight">{banner.button_label}</Link>
              : <a href={banner.button_link} className="mt-3 inline-flex min-h-[44px] items-center rounded-ctl bg-honey px-4 font-semibold text-midnight">{banner.button_label}</a>)}
          </div>
        )}
      </section>
      {!banner?.title && <h1 className="sr-only">Katalog {site?.settings.identity?.name ?? 'CIMAU SNACK'}</h1>}

      <ClosedNotice />
      <Announcements placement="katalog" />

      {featured.length > 0 && !q && cid === 'all' && (
        <section aria-labelledby="unggulan">
          <h2 id="unggulan" className="mb-3 text-lg">Pilihan kami</h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">{featured.map((p) => <Card key={p.id} p={p} />)}</ul>
        </section>
      )}

      <section aria-labelledby="semua">
        <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="semua" className="text-lg">Semua produk</h2>
          <div className="relative sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-steel" aria-hidden />
            <Input type="search" aria-label="Cari produk" placeholder="Cari nama produk" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
          </div>
        </div>
        {(cat.data?.categories.length ?? 0) > 0 && (
          <div className="scroll-x -mx-4 mb-4 flex gap-2 px-4 pb-1" role="group" aria-label="Kategori">
            {[{ id: 'all', name: 'Semua' }, ...(cat.data?.categories ?? [])].map((c) => (
              <button key={c.id} type="button" aria-pressed={cid === c.id} onClick={() => setCid(c.id)}
                className={cx('min-h-[44px] shrink-0 rounded-ctl border px-4 text-sm font-medium', cid === c.id ? 'border-navy bg-navy text-white' : 'border-cool bg-white text-slate2 hover:border-navy')}>{c.name}</button>
            ))}
          </div>
        )}
        {cat.isLoading ? <ul className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Memuat produk">{Array.from({ length: 8 }, (_, i) => <li key={i}><Skeleton className="aspect-[4/5] w-full" /></li>)}</ul>
          : cat.isError ? <ErrorState message={(cat.error as Error).message} onRetry={() => cat.refetch()} />
          : list.length === 0 ? <EmptyState image={FALLBACK.mascot} title={q || cid !== 'all' ? 'Tidak ada produk yang cocok' : 'Produk belum tersedia'} message={q || cid !== 'all' ? 'Coba kata kunci lain atau pilih kategori Semua.' : 'Katalog sedang disiapkan. Silakan kembali lagi nanti.'} />
          : <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{list.map((p, i) => <Card key={p.id} p={p} first={i < 4} />)}</ul>}
      </section>
    </div>
  )
}
