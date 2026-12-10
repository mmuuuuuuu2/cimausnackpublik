import { NavLink, Link, Outlet, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import { MessageCircle, Package, ShoppingBag, Store } from 'lucide-react'
import { useCart } from '@/lib/cart'
import { logoUrl, useSite } from '@/lib/site'
import { waLink } from '@/lib/format'
import { cx } from '@/components/ui'

const nav = [
  { to: '/katalog', label: 'Katalog', icon: Store },
  { to: '/keranjang', label: 'Keranjang', icon: ShoppingBag },
  { to: '/pesanan', label: 'Lacak pesanan', icon: Package },
  { to: '/kontak', label: 'Kontak', icon: MessageCircle },
]

export function CustomerLayout() {
  const { data: site } = useSite()
  const { count } = useCart()
  const loc = useLocation()
  const id = site?.settings.identity
  useEffect(() => { window.scrollTo({ top: 0 }) }, [loc.pathname])
  useEffect(() => { document.title = id?.name ? `${id.name}${id.tagline ? ' | ' + id.tagline : ''}` : 'CIMAU SNACK' }, [id])

  const link = ({ isActive }: { isActive: boolean }) => cx('relative inline-flex min-h-[44px] items-center gap-1.5 px-2 text-[15px] font-medium transition-colors', isActive ? 'text-midnight' : 'text-steel hover:text-midnight')
  const wa = waLink(id?.whatsapp)

  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      <a href="#utama" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-ctl focus:bg-white focus:px-3 focus:py-2">Lewati ke isi halaman</a>
      <header className="sticky top-0 z-30 border-b border-silver bg-cream/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:h-16">
          <Link to="/katalog" className="flex items-center gap-2" aria-label={`${id?.name ?? 'CIMAU SNACK'}, ke katalog`}>
            <img src={logoUrl(site)} alt="" width={40} height={40} className="h-9 w-9 object-contain sm:h-10 sm:w-10" />
            <span className="text-lg font-semibold tracking-tight">{id?.name ?? 'CIMAU SNACK'}</span>
          </Link>
          <nav aria-label="Menu utama" className="hidden items-center gap-4 md:flex">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} className={link}>
                {({ isActive }) => (<>{n.label}{n.to === '/keranjang' && count > 0 && <span className="rounded-full bg-honey px-1.5 text-xs font-semibold text-midnight">{count}</span>}
                  {isActive && <span className="absolute inset-x-2 -bottom-px h-0.5 bg-honey" />}</>)}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      <main id="utama" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 md:pb-12 md:pt-8"><Outlet /></main>

      <footer className="border-t border-silver bg-paper pb-24 md:pb-0">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <img src={logoUrl(site, 'footer')} alt="" width={56} height={56} className="mb-3 h-14 w-14 object-contain" />
            <p className="font-semibold">{id?.name ?? 'CIMAU SNACK'}</p>
            {id?.tagline && <p className="mt-1 text-sm text-slate2">{id.tagline}</p>}
          </div>
          <div className="text-sm text-slate2">
            <p className="mb-2 font-semibold text-midnight">Hubungi kami</p>
            {id?.address && <p className="mb-1">{id.address}</p>}
            {id?.hours && <p className="mb-1">Jam layanan: {id.hours}</p>}
            {wa && <a className="underline underline-offset-2" href={wa} target="_blank" rel="noreferrer">WhatsApp {id?.whatsapp}</a>}
            {id?.email && <p><a className="underline underline-offset-2" href={`mailto:${id.email}`}>{id.email}</a></p>}
          </div>
          <div className="text-sm">
            <ul className="space-y-1">
              <li><Link className="inline-flex min-h-[44px] items-center underline underline-offset-2" to="/kebijakan">Kebijakan harga dan pembayaran</Link></li>
              <li><Link className="inline-flex min-h-[44px] items-center underline underline-offset-2" to="/pesanan">Lacak pesanan</Link></li>
            </ul>
          </div>
        </div>
      </footer>

      <nav aria-label="Menu cepat" className="fixed inset-x-0 bottom-0 z-30 border-t border-silver bg-white md:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
        <ul className="grid grid-cols-4">
          {nav.map((n) => (
            <li key={n.to}>
              <NavLink to={n.to} className={({ isActive }) => cx('relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive ? 'text-midnight' : 'text-steel')}>
                {({ isActive }) => (<>
                  {isActive && <span className="absolute inset-x-5 top-0 h-0.5 bg-honey" />}
                  <span className="relative"><n.icon className="h-5 w-5" aria-hidden />{n.to === '/keranjang' && count > 0 && <span className="absolute -right-2.5 -top-1.5 rounded-full bg-honey px-1 text-[10px] font-bold text-midnight">{count}</span>}</span>
                  {n.label === 'Lacak pesanan' ? 'Lacak' : n.label}
                </>)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
