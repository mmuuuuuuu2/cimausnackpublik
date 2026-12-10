import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, BarChart3, Boxes, ChefHat, ClipboardList, FolderTree, Globe, Handshake, LayoutDashboard, LogOut, Menu, MessageSquareWarning, PanelLeftClose, PanelLeftOpen, Package, Receipt, Settings, ShoppingBasket, Truck, Users, WifiOff, Wallet } from 'lucide-react'
import { useAuth } from '@/lib/auth'
import { supabase } from '@/lib/supabase'
import { dateTime } from '@/lib/format'
import { Button, cx, EmptyState, IconButton, Overlay, Spinner } from '@/components/ui'
import { FALLBACK } from '@/lib/site'

interface Item { to: string; label: string; module: string; icon: typeof Package }
const groups: { title: string; items: Item[] }[] = [
  { title: 'Ringkasan', items: [{ to: 'dashboard', label: 'Dashboard', module: 'dashboard', icon: LayoutDashboard }] },
  { title: 'Katalog', items: [
    { to: 'produk', label: 'Produk', module: 'produk', icon: Package },
    { to: 'kategori', label: 'Kategori', module: 'kategori', icon: FolderTree }] },
  { title: 'Penjualan', items: [
    { to: 'pesanan', label: 'Pesanan', module: 'pesanan', icon: ClipboardList },
    { to: 'transaksi', label: 'Transaksi', module: 'transaksi', icon: Receipt },
    { to: 'pengiriman', label: 'Pengiriman', module: 'pengiriman', icon: Truck },
    { to: 'komplain', label: 'Komplain', module: 'komplain', icon: MessageSquareWarning },
    { to: 'customer', label: 'Customer', module: 'customer', icon: Users }] },
  { title: 'Operasional', items: [
    { to: 'stok', label: 'Stok', module: 'stok', icon: Boxes },
    { to: 'produksi', label: 'Produksi', module: 'produksi', icon: ChefHat },
    { to: 'supplier', label: 'Supplier', module: 'supplier', icon: Handshake },
    { to: 'pembelian', label: 'Pembelian', module: 'pembelian', icon: ShoppingBasket }] },
  { title: 'Bisnis', items: [
    { to: 'keuangan', label: 'Keuangan', module: 'keuangan', icon: Wallet },
    { to: 'laporan', label: 'Laporan', module: 'laporan', icon: BarChart3 }] },
  { title: 'Website', items: [
    { to: 'konten', label: 'Konten website', module: 'konten', icon: Globe },
    { to: 'pengaturan', label: 'Pengaturan', module: 'pengaturan', icon: Settings }] },
]

function useOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  return on
}

function Bell_() {
  const qc = useQueryClient()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const q = useQuery({
    queryKey: ['notifications'], refetchInterval: 60_000,
    queryFn: async () => { const { data, error } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(30); if (error) throw error; return data },
  })
  const unread = (q.data ?? []).filter((n) => !n.is_read).length
  const markAll = async () => { await supabase.from('notifications').update({ is_read: true }).eq('is_read', false); qc.invalidateQueries({ queryKey: ['notifications'] }) }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Notifikasi${unread ? `, ${unread} belum dibaca` : ''}`} className="relative inline-flex h-11 w-11 items-center justify-center rounded-ctl text-navy hover:bg-silver/50">
        <Bell className="h-5 w-5" aria-hidden />
        {unread > 0 && <span className="absolute right-1.5 top-1.5 min-w-[18px] rounded-full bg-bad px-1 text-center text-[11px] font-bold leading-[18px] text-white">{unread > 9 ? '9+' : unread}</span>}
      </button>
      <Overlay open={open} onClose={() => setOpen(false)} title="Notifikasi" variant="drawer" footer={unread > 0 ? <Button variant="secondary" onClick={markAll}>Tandai semua dibaca</Button> : undefined}>
        {q.isLoading ? <Spinner /> : q.isError ? <p role="alert" className="text-sm text-bad">Notifikasi tidak dapat dimuat.</p>
          : !q.data?.length ? <EmptyState title="Belum ada notifikasi" message="Pesanan baru, bukti bayar, komplain, dan stok menipis muncul di sini." />
          : <ul className="divide-y divide-silver">{q.data.map((n) => (
            <li key={n.id}>
              <button type="button" className="block w-full py-3 text-left" onClick={async () => {
                if (!n.is_read) { await supabase.from('notifications').update({ is_read: true }).eq('id', n.id); qc.invalidateQueries({ queryKey: ['notifications'] }) }
                setOpen(false); if (n.link) nav(n.link.startsWith('/') ? n.link : `/admin/${n.link}`)
              }}>
                <span className={cx('block text-sm', !n.is_read ? 'font-semibold' : 'text-slate2')}>{n.title}</span>
                {n.body && <span className="block text-sm text-steel">{n.body}</span>}
                <span className="mt-0.5 block text-xs text-steel">{dateTime(n.created_at)}</span>
              </button>
            </li>))}</ul>}
      </Overlay>
    </>
  )
}

export function AdminLayout() {
  const { loading, profile, can, logout } = useAuth()
  const loc = useLocation()
  const online = useOnline()
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('cimau.nav') === '1' } catch { return false } })
  const [sheet, setSheet] = useState(false)
  useEffect(() => { setSheet(false) }, [loc.pathname])
  useEffect(() => { try { localStorage.setItem('cimau.nav', collapsed ? '1' : '0') } catch { /* abaikan */ } }, [collapsed])
  const visible = useMemo(() => groups.map((g) => ({ ...g, items: g.items.filter((i) => can(i.module)) })).filter((g) => g.items.length), [can])
  const current = visible.flatMap((g) => g.items).find((i) => loc.pathname.endsWith('/' + i.to))
  useEffect(() => { document.title = `${current?.label ?? 'Admin'} | CIMAU SNACK` }, [current])

  if (loading) return <div className="grid min-h-dvh place-items-center"><Spinner label="Memeriksa sesi login" /></div>
  if (!profile) return <Navigate to="/" replace state={{ from: loc.pathname }} />
  const sub = loc.pathname.split('/')[2]
  const blocked = sub && !can(sub === 'dashboard' ? 'dashboard' : sub) && groups.some((g) => g.items.some((i) => i.to === sub))

  const NavList = ({ compact }: { compact: boolean }) => (
    <nav aria-label="Menu admin" className="space-y-4">
      {visible.map((g) => (
        <div key={g.title}>
          {!compact && <p className="mb-1 px-3 text-xs font-medium text-cool">{g.title}</p>}
          {compact && <div className="mx-3 mb-1 border-t border-slate2/60" />}
          <ul className="space-y-0.5">
            {g.items.map((i) => (
              <li key={i.to}>
                <NavLink to={`/admin/${i.to}`} title={compact ? i.label : undefined} aria-label={compact ? i.label : undefined}
                  className={({ isActive }) => cx('relative flex min-h-[44px] items-center gap-3 rounded-ctl px-3 text-[15px] transition-colors', compact && 'justify-center px-0',
                    isActive ? 'bg-slate2 font-semibold text-white' : 'text-silver hover:bg-slate2/60 hover:text-white')}>
                  {({ isActive }) => (<>
                    {isActive && <span className="absolute inset-y-2 left-0 w-1 rounded-r bg-honey" aria-hidden />}
                    <i.icon className="h-5 w-5 shrink-0" aria-hidden />{!compact && i.label}
                  </>)}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )

  return (
    <div className="min-h-dvh bg-paper md:flex">
      <a href="#isi" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-ctl focus:bg-white focus:px-3 focus:py-2">Lewati ke isi halaman</a>
      <aside className={cx('sticky top-0 hidden h-dvh shrink-0 flex-col bg-navy transition-[width] md:flex', collapsed ? 'w-[68px]' : 'w-60')}>
        <div className={cx('flex h-16 items-center gap-2 px-3', collapsed && 'justify-center')}>
          <img src={FALLBACK.logo} alt="" width={36} height={36} className="h-9 w-9 rounded-md bg-cream object-contain p-0.5" />
          {!collapsed && <span className="font-semibold text-white">CIMAU SNACK</span>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2"><NavList compact={collapsed} /></div>
        <div className="space-y-1 border-t border-slate2/60 p-2">
          <button type="button" aria-expanded={!collapsed} onClick={() => setCollapsed((c) => !c)} className={cx('flex min-h-[44px] w-full items-center gap-3 rounded-ctl px-3 text-sm text-silver hover:bg-slate2/60', collapsed && 'justify-center px-0')} title={collapsed ? 'Lebarkan menu' : undefined}>
            {collapsed ? <PanelLeftOpen className="h-5 w-5" aria-label="Lebarkan menu" /> : <><PanelLeftClose className="h-5 w-5" aria-hidden />Ciutkan menu</>}
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-silver bg-white px-3 md:h-16 md:px-6">
          <button type="button" className="inline-flex min-h-[44px] items-center gap-2 rounded-ctl px-2 text-sm font-medium text-navy hover:bg-silver/50 md:hidden" onClick={() => setSheet(true)}>
            <Menu className="h-5 w-5" aria-hidden />Menu
          </button>
          <h2 className="hidden text-base font-semibold md:block">{current?.label ?? 'Admin'}</h2>
          <div className="ml-auto flex items-center gap-1">
            {!online && <span role="status" className="mr-1 inline-flex items-center gap-1.5 rounded-md bg-warn-soft px-2 py-1 text-xs font-semibold text-warn"><WifiOff className="h-3.5 w-3.5" aria-hidden />Offline</span>}
            <Link to="/katalog" target="_blank" className="hidden min-h-[44px] items-center rounded-ctl px-3 text-sm font-medium text-navy hover:bg-silver/50 sm:inline-flex">Lihat toko</Link>
            <Bell_ />
            <div className="hidden text-right leading-tight sm:block"><p className="max-w-[160px] truncate text-sm font-medium">{profile.full_name || profile.email}</p><p className="text-xs capitalize text-steel">{profile.role}</p></div>
            <IconButton label="Keluar" onClick={async () => { await logout() }}><LogOut className="h-5 w-5" /></IconButton>
          </div>
        </header>
        <main id="isi" className="mx-auto w-full max-w-[1400px] px-3 py-5 pb-24 md:px-6 md:py-6">
          {blocked ? <EmptyState title="Anda tidak punya akses ke halaman ini" message="Hubungi pemilik bisnis jika Anda memerlukan akses." /> : <Outlet />}
        </main>
      </div>

      <Overlay open={sheet} onClose={() => setSheet(false)} title="Menu" variant="drawer">
        <div className="-mx-2 rounded-card bg-navy p-2"><NavList compact={false} /></div>
        <p className="mt-4 text-sm text-steel">Masuk sebagai {profile.email} ({profile.role})</p>
        <Button variant="secondary" className="mt-3" onClick={async () => { await logout() }}>Keluar</Button>
      </Overlay>
    </div>
  )
}
