import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertTriangle } from 'lucide-react'
import { BarChart } from '@/components/Chart'
import { usePeriod } from '@/components/Period'
import { Badge, ErrorState, Notice, PageHeader, Skeleton, Stat } from '@/components/ui'
import { dateTime, number, rupiah } from '@/lib/format'
import { rpc } from '@/lib/api'

export default function Dashboard() {
  const { period, ui } = usePeriod('7d')
  const q = useQuery({ queryKey: ['dashboard', period.from, period.to], queryFn: () => rpc<any>('dashboard_summary', { p_from: period.from, p_to: period.to }), refetchInterval: 60_000 })
  const d = q.data
  const todo: { to: string; label: string; n: number }[] = d ? [
    { to: '/admin/transaksi', label: 'Bukti pembayaran menunggu verifikasi', n: d.pending_proofs },
    { to: '/admin/pesanan', label: 'Pesanan baru atau menunggu diproses (periode ini)', n: d.orders_new },
    { to: '/admin/komplain', label: 'Komplain terbuka', n: d.complaints_open },
  ].filter((t) => t.n > 0) : []
  return (
    <div>
      <PageHeader title="Dashboard" description={`Ringkasan ${period.label.toLowerCase()}, zona waktu WIB.`} actions={ui} />
      {q.isError ? <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /> : q.isLoading || !d ? (
        <div className="space-y-4"><Skeleton className="h-24 w-full" /><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div><Skeleton className="h-56 w-full" /></div>
      ) : (
        <div className="space-y-5">
          {d.website_status === 'ditutup' && <Notice tone="warn" title="Website sedang ditutup">Pelanggan tidak bisa membuat pesanan baru. Buka kembali di <Link className="underline" to="/admin/pengaturan">Pengaturan</Link>.</Notice>}
          <section aria-labelledby="tindakan" className="card p-4">
            <h2 id="tindakan" className="mb-2 text-lg">Perlu tindakan</h2>
            {todo.length === 0 && d.low_stock.length === 0 ? <p className="text-sm text-steel">Tidak ada yang menunggu. Verifikasi pembayaran, komplain, dan stok menipis akan muncul di sini.</p> :
              <ul className="divide-y divide-silver">{todo.map((t) => <li key={t.to}><Link to={t.to} className="flex min-h-[48px] items-center justify-between gap-3 py-2 hover:text-navy"><span>{t.label}</span><Badge tone="warn">{t.n}</Badge></Link></li>)}
                {d.low_stock.length > 0 && <li><Link to="/admin/stok" className="flex min-h-[48px] items-center justify-between gap-3 py-2"><span className="inline-flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-bad" aria-hidden />Stok menipis: {d.low_stock.map((s: any) => s.name).slice(0, 3).join(', ')}{d.low_stock.length > 3 && ` dan ${d.low_stock.length - 3} lainnya`}</span><Badge tone="bad">{d.low_stock.length}</Badge></Link></li>}</ul>}
          </section>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Omzet" value={rupiah(d.omzet)} sub={`${number(d.orders)} pesanan tidak dibatalkan`} />
            <Stat label="Laba kotor" value={rupiah(d.gross_profit)} sub={d.items_without_hpp > 0 ? `${d.items_without_hpp} item belum punya HPP` : 'Omzet dikurangi HPP'} tone={d.gross_profit < 0 ? 'bad' : undefined} />
            <Stat label="Kas masuk" value={rupiah(d.cash_in)} sub={`Kas bersih ${rupiah(d.cash_net)}`} />
            <Stat label="Piutang berjalan" value={rupiah(d.receivable)} sub={`${number(d.receivable_orders)} pesanan belum lunas`} />
          </div>

          <section aria-labelledby="grafik" className="card p-4"><h2 id="grafik" className="mb-2 text-lg">Omzet per hari</h2>
            {d.daily.length === 0 ? <p className="text-sm text-steel">Belum ada penjualan pada periode ini.</p> : <BarChart label="Omzet per hari pada periode terpilih" data={d.daily.map((x: any) => ({ label: new Date(x.day + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }), value: Number(x.omzet) }))} />}</section>

          <div className="grid gap-5 lg:grid-cols-2">
            <section aria-labelledby="top" className="card p-4"><h2 id="top" className="mb-2 text-lg">Produk terlaris</h2>
              {d.top_products.length === 0 ? <p className="text-sm text-steel">Belum ada produk terjual pada periode ini.</p> : <ol className="divide-y divide-silver text-sm">{d.top_products.map((p: any) => <li key={p.name} className="flex justify-between gap-3 py-2"><span>{p.name}</span><span className="tabular-nums text-slate2">{number(p.qty)} terjual, {rupiah(p.revenue)}</span></li>)}</ol>}</section>
            <section aria-labelledby="aktif" className="card p-4"><h2 id="aktif" className="mb-2 text-lg">Aktivitas terbaru</h2>
              {d.recent_activity.length === 0 ? <p className="text-sm text-steel">Belum ada aktivitas tercatat.</p> : <ul className="divide-y divide-silver text-sm">{d.recent_activity.map((a: any, i: number) => <li key={i} className="py-2">{a.summary}<span className="block text-xs text-steel">{a.actor_email ?? 'sistem'}, {dateTime(a.created_at)}</span></li>)}</ul>}</section>
          </div>
          <div className="grid gap-3 sm:grid-cols-3"><Stat label="Pesanan diproses" value={number(d.orders_processing)} /><Stat label="Pesanan selesai" value={number(d.orders_done)} /><Stat label="Total pesanan periode" value={number(d.orders_all)} /></div>
        </div>
      )}
    </div>
  )
}
