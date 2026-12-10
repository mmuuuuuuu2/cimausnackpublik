import { useQuery } from '@tanstack/react-query'
import { usePeriod } from '@/components/Period'
import { CrudPage } from '@/components/crud'
import { Badge, DataTable, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonRows, Stat, Tabs, type Column } from '@/components/ui'
import { dateOnly, number, rupiah } from '@/lib/format'
import { fetchAll, supabase } from '@/lib/db'
import { rpc } from '@/lib/api'
import { useState } from 'react'

function List({ loading, rows, columns, rowKey, empty }: { loading: boolean; rows: any[]; columns: Column<any>[]; rowKey: (r: any) => string; empty: string }) {
  if (loading) return <SkeletonRows />
  if (rows.length === 0) return <EmptyState title={empty} />
  return <DataTable rows={rows} columns={columns} rowKey={rowKey} />
}

const CATEGORIES = ['Gaji', 'Listrik dan air', 'Sewa', 'Transportasi', 'Pemasaran', 'Perlengkapan', 'Perawatan', 'Lainnya']

function Row({ label, value, strong, hint }: { label: string; value: number; strong?: boolean; hint?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-2 ${strong ? 'border-t border-silver font-semibold' : ''}`}>
      <dt className="text-sm text-slate2">{label}{hint && <span className="block text-xs font-normal text-steel">{hint}</span>}</dt>
      <dd className={`tabular-nums ${value < 0 ? 'text-bad' : ''}`}>{rupiah(value)}</dd>
    </div>
  )
}

function Summary() {
  const { period, ui } = usePeriod('month')
  const q = useQuery({ queryKey: ['report_summary', period.from, period.to], queryFn: () => rpc<any>('report_summary', { p_from: period.from, p_to: period.to }) })
  const d = q.data
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3"><p className="text-sm text-steel">Periode: {period.label}</p>{ui}</div>
      {q.isError ? <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /> : q.isLoading || !d ? <Skeleton className="h-64 w-full" /> : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Omzet" value={rupiah(d.omzet)} sub={`${number(d.orders)} pesanan`} />
            <Stat label="Laba kotor" value={rupiah(d.gross_profit)} tone={d.gross_profit < 0 ? 'bad' : undefined} sub={d.items_without_hpp > 0 ? `${d.items_without_hpp} item belum punya HPP` : undefined} />
            <Stat label="Laba bersih" value={rupiah(d.net_profit)} tone={d.net_profit < 0 ? 'bad' : undefined} />
            <Stat label="Kas bersih" value={rupiah(d.cash_net)} tone={d.cash_net < 0 ? 'bad' : undefined} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card p-4" aria-labelledby="lr"><h2 id="lr" className="mb-1 text-lg">Laba rugi</h2>
              <dl className="divide-y divide-silver/60">
                <Row label="Omzet produk" value={d.omzet} hint="Subtotal dikurangi diskon pesanan, ditambah penyesuaian disetujui" />
                <Row label="HPP (snapshot saat pesanan)" value={-d.hpp} />
                <Row label="Laba kotor" value={d.gross_profit} strong />
                <Row label="Biaya tambahan pembayaran" value={d.payment_fee_total} />
                <Row label="Pengeluaran operasional" value={-d.expenses} />
                <Row label="Refund dibayar" value={-d.refunds_paid} />
                <Row label="Laba bersih" value={d.net_profit} strong />
              </dl>
              <p className="mt-2 text-xs text-steel">Diskon yang sudah diberikan pada periode ini: {rupiah(d.discount_total)}. Ongkos kirim ditagih terpisah dan tidak masuk omzet produk.</p>
            </section>
            <section className="card p-4" aria-labelledby="kas"><h2 id="kas" className="mb-1 text-lg">Arus kas</h2>
              <dl className="divide-y divide-silver/60">
                <Row label="Kas masuk dari produk" value={d.cash_in_product} />
                <Row label="Kas masuk dari ongkos kirim" value={d.cash_in_shipping} />
                <Row label="Total kas masuk" value={d.cash_in} strong />
                <Row label="Pembelian bahan dibayar" value={-d.purchases_paid} />
                <Row label="Pengeluaran operasional" value={-d.expenses} />
                <Row label="Refund dibayar" value={-d.refunds_paid} />
                <Row label="Total kas keluar" value={-d.cash_out} strong />
                <Row label="Kas bersih" value={d.cash_net} strong />
              </dl>
              <p className="mt-2 text-xs text-steel">Pembelian bahan dihitung sebagai arus kas, bukan beban laba rugi. Biayanya masuk lewat HPP saat produk terjual.</p>
            </section>
          </div>
        </>
      )}
    </div>
  )
}

function Expenses() {
  return (
    <CrudPage module="keuangan" table="expenses" title="Pengeluaran" singular="Pengeluaran" description="Catat biaya operasional di luar pembelian bahan, misalnya gaji, listrik, atau transportasi."
      orderBy={[{ column: 'expense_date', ascending: false }, { column: 'created_at', ascending: false }]} searchColumns={['description', 'category']} deletable
      defaults={{ expense_date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' }), category: CATEGORIES[0] }}
      filter={{ key: 'category', label: 'Kategori', options: CATEGORIES.map((c) => ({ value: c, label: c })) }}
      columns={[
        { key: 'd', label: 'Tanggal', primary: true, render: (r) => dateOnly(r.expense_date) },
        { key: 'c', label: 'Kategori', render: (r) => <Badge>{r.category}</Badge> },
        { key: 'x', label: 'Keterangan', render: (r) => r.description || '-' },
        { key: 'a', label: 'Jumlah', align: 'right', render: (r) => <span className="tabular-nums">{rupiah(r.amount)}</span> },
      ]}
      fields={[
        { key: 'expense_date', label: 'Tanggal', type: 'date', required: true, half: true },
        { key: 'category', label: 'Kategori', type: 'select', required: true, half: true, options: CATEGORIES.map((c) => ({ value: c, label: c })) },
        { key: 'amount', label: 'Jumlah', type: 'money', required: true, min: 1, half: true },
        { key: 'method', label: 'Dibayar lewat', type: 'text', half: true, hint: 'Contoh: tunai, transfer BCA.' },
        { key: 'description', label: 'Keterangan', type: 'textarea', maxLength: 300 },
      ]} />
  )
}

function Receivables() {
  const q = useQuery({
    queryKey: ['receivables'],
    queryFn: async () => {
      const orders = await fetchAll<any>((a, b) => supabase.from('orders').select('order_no,customer_name,created_at,total,paid_total,shipping_total,shipping_paid,status').not('status', 'in', '(dibatalkan)').order('created_at', { ascending: false }).range(a, b))
      const purchases = await fetchAll<any>((a, b) => supabase.from('purchases').select('purchase_no,purchase_date,total,paid_amount,status,suppliers(name)').in('status', ['dipesan', 'diterima']).order('purchase_date', { ascending: false }).range(a, b))
      return {
        orders: orders.map((o) => ({ ...o, due: Math.max(Number(o.total) - Number(o.paid_total), 0) + Math.max(Number(o.shipping_total) - Number(o.shipping_paid), 0) })).filter((o) => o.due > 0),
        purchases: purchases.map((p) => ({ ...p, due: Math.max(Number(p.total) - Number(p.paid_amount), 0) })).filter((p) => p.due > 0),
      }
    },
  })
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  const d = q.data
  const sumO = d?.orders.reduce((s, o) => s + o.due, 0) ?? 0
  const sumP = d?.purchases.reduce((s, p) => s + p.due, 0) ?? 0
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2"><Stat label="Piutang dari pelanggan" value={rupiah(sumO)} sub={`${d?.orders.length ?? 0} pesanan belum lunas`} /><Stat label="Hutang ke supplier" value={rupiah(sumP)} sub={`${d?.purchases.length ?? 0} pembelian belum lunas`} /></div>
      <section aria-labelledby="piu"><h2 id="piu" className="mb-2 text-lg">Pesanan belum lunas</h2>
        <List loading={q.isLoading} rows={d?.orders ?? []} rowKey={(r) => r.order_no} empty="Semua pesanan aktif sudah lunas." columns={[
          { key: 'n', label: 'Pesanan', primary: true, render: (r) => r.order_no },
          { key: 'c', label: 'Pelanggan', render: (r) => r.customer_name },
          { key: 'd', label: 'Tanggal', hideOnMobile: true, render: (r) => dateOnly(r.created_at) },
          { key: 'a', label: 'Sisa tagihan', align: 'right', render: (r) => <span className="tabular-nums">{rupiah(r.due)}</span> },
        ]} />
      </section>
      <section aria-labelledby="hut"><h2 id="hut" className="mb-2 text-lg">Pembelian belum lunas</h2>
        <List loading={q.isLoading} rows={d?.purchases ?? []} rowKey={(r) => r.purchase_no} empty="Tidak ada hutang pembelian." columns={[
          { key: 'n', label: 'Pembelian', primary: true, render: (r) => r.purchase_no },
          { key: 's', label: 'Supplier', render: (r) => r.suppliers?.name ?? '-' },
          { key: 'd', label: 'Tanggal', hideOnMobile: true, render: (r) => dateOnly(r.purchase_date) },
          { key: 'a', label: 'Sisa hutang', align: 'right', render: (r) => <span className="tabular-nums">{rupiah(r.due)}</span> },
        ]} />
      </section>
    </div>
  )
}

export default function Finance() {
  const [tab, setTab] = useState('ringkasan')
  return (
    <div>
      <PageHeader title="Keuangan" description="Laba rugi, arus kas, pengeluaran, piutang, dan hutang." />
      <Tabs label="Bagian keuangan" value={tab} onChange={setTab} tabs={[{ id: 'ringkasan', label: 'Ringkasan' }, { id: 'pengeluaran', label: 'Pengeluaran' }, { id: 'piutang', label: 'Piutang dan hutang' }]} />
      <div className="mt-4">{tab === 'ringkasan' ? <Summary /> : tab === 'pengeluaran' ? <Expenses /> : <Receivables />}</div>
    </div>
  )
}
