import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { usePeriod } from '@/components/Period'
import { Button, DataTable, EmptyState, ErrorState, Field, PageHeader, Select, SkeletonRows, useToast, type Column } from '@/components/ui'
import { dateOnly, number, rupiah, ORDER_STATUS } from '@/lib/format'
import { fetchAll, supabase } from '@/lib/db'
import { rpc } from '@/lib/api'
import { exportCsv, exportPdf, exportXlsx, type Cell, type Sheet } from '@/lib/export'

type Built = { headers: string[]; rows: Cell[][]; money?: number[]; note?: string }
interface Def { id: string; label: string; build: (from: string, to: string, f: string, t: string) => Promise<Built> }

const DEFS: Def[] = [
  { id: 'penjualan', label: 'Penjualan', build: async (from, to) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('orders').select('order_no,created_at,customer_name,status,subtotal,order_discount,adjustment_amount,payment_fee,total').gte('created_at', from).lt('created_at', to).order('created_at').range(a, b))
    return { headers: ['No. pesanan', 'Tanggal', 'Pelanggan', 'Status', 'Subtotal', 'Diskon pesanan', 'Penyesuaian', 'Biaya pembayaran', 'Total'], money: [4, 5, 6, 7, 8],
      rows: rows.map((o) => [o.order_no, dateOnly(o.created_at), o.customer_name, ORDER_STATUS[o.status]?.label ?? o.status, o.subtotal, o.order_discount, o.adjustment_amount, o.payment_fee, o.total]) }
  } },
  { id: 'produk', label: 'Produk terjual', build: async (from, to) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('order_items').select('product_name,variant_name,qty,subtotal,hpp_unit,orders!inner(created_at,status)').gte('orders.created_at', from).lt('orders.created_at', to).neq('orders.status', 'dibatalkan').range(a, b))
    const m = new Map<string, { n: string; q: number; r: number; h: number }>()
    for (const r of rows) { const k = `${r.product_name}|${r.variant_name ?? ''}`; const x = m.get(k) ?? { n: r.variant_name ? `${r.product_name} (${r.variant_name})` : r.product_name, q: 0, r: 0, h: 0 }; x.q += r.qty; x.r += Number(r.subtotal); x.h += Number(r.hpp_unit) * r.qty; m.set(k, x) }
    return { headers: ['Produk', 'Jumlah terjual', 'Pendapatan', 'HPP', 'Laba kotor'], money: [2, 3, 4], rows: [...m.values()].sort((a, b) => b.q - a.q).map((x) => [x.n, x.q, x.r, Math.round(x.h), Math.round(x.r - x.h)]) }
  } },
  { id: 'labarugi', label: 'Laba rugi', build: async (from, to) => {
    const d = await rpc<any>('report_summary', { p_from: from, p_to: to })
    return { headers: ['Komponen', 'Jumlah'], money: [1], rows: [['Omzet', d.omzet], ['HPP', -d.hpp], ['Laba kotor', d.gross_profit], ['Biaya tambahan pembayaran', d.payment_fee_total], ['Pengeluaran operasional', -d.expenses], ['Refund dibayar', -d.refunds_paid], ['Laba bersih', d.net_profit]], note: d.items_without_hpp > 0 ? `${d.items_without_hpp} item belum punya HPP, laba kotor bisa terlalu tinggi.` : undefined }
  } },
  { id: 'kas', label: 'Arus kas', build: async (from, to) => {
    const d = await rpc<any>('report_summary', { p_from: from, p_to: to })
    return { headers: ['Komponen', 'Jumlah'], money: [1], rows: [['Kas masuk produk', d.cash_in_product], ['Kas masuk ongkos kirim', d.cash_in_shipping], ['Total kas masuk', d.cash_in], ['Pembelian bahan dibayar', -d.purchases_paid], ['Pengeluaran operasional', -d.expenses], ['Refund dibayar', -d.refunds_paid], ['Total kas keluar', -d.cash_out], ['Kas bersih', d.cash_net]] }
  } },
  { id: 'pembayaran', label: 'Pembayaran diterima', build: async (from, to) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('payments').select('amount,kind,method,status,paid_at,orders(order_no,customer_name)').gte('paid_at', from).lt('paid_at', to).order('paid_at').range(a, b))
    return { headers: ['Tanggal', 'Pesanan', 'Pelanggan', 'Jenis', 'Metode', 'Status', 'Jumlah'], money: [6], rows: rows.map((p) => [dateOnly(p.paid_at), p.orders?.order_no, p.orders?.customer_name, p.kind === 'shipping' ? 'Ongkos kirim' : 'Produk', p.method, p.status.replace(/_/g, ' '), p.amount]) }
  } },
  { id: 'pengeluaran', label: 'Pengeluaran', build: async (_f, _t, f, t) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('expenses').select('expense_date,category,description,method,amount').gte('expense_date', f).lte('expense_date', t).order('expense_date').range(a, b))
    return { headers: ['Tanggal', 'Kategori', 'Keterangan', 'Dibayar lewat', 'Jumlah'], money: [4], rows: rows.map((e) => [dateOnly(e.expense_date), e.category, e.description, e.method, e.amount]) }
  } },
  { id: 'pembelian', label: 'Pembelian bahan', build: async (_f, _t, f, t) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('purchases').select('purchase_no,purchase_date,status,total,paid_amount,suppliers(name)').gte('purchase_date', f).lte('purchase_date', t).neq('status', 'dibatalkan').order('purchase_date').range(a, b))
    return { headers: ['No. pembelian', 'Tanggal', 'Supplier', 'Status', 'Total', 'Dibayar', 'Sisa'], money: [4, 5, 6], rows: rows.map((p) => [p.purchase_no, dateOnly(p.purchase_date), p.suppliers?.name, p.status, p.total, p.paid_amount, Number(p.total) - Number(p.paid_amount)]) }
  } },
  { id: 'stokbahan', label: 'Stok bahan (saat ini)', build: async () => {
    const rows = await fetchAll<any>((a, b) => supabase.from('ingredients').select('name,kind,unit,stock_qty,min_stock,unit_cost').eq('is_active', true).order('name').range(a, b))
    return { headers: ['Nama', 'Jenis', 'Satuan', 'Stok', 'Stok minimum', 'Harga terakhir', 'Nilai stok'], money: [5, 6], rows: rows.map((i) => [i.name, i.kind, i.unit, Number(i.stock_qty), Number(i.min_stock), Number(i.unit_cost), Math.round(Number(i.stock_qty) * Number(i.unit_cost))]), note: 'Posisi stok saat laporan dibuka, tidak terpengaruh periode.' }
  } },
  { id: 'stokjadi', label: 'Stok produk jadi (saat ini)', build: async () => {
    const rows = await fetchAll<any>((a, b) => supabase.from('product_variants').select('name,sku,stock_qty,track_stock,products(name)').eq('is_archived', false).range(a, b))
    return { headers: ['Produk', 'Varian', 'SKU', 'Stok', 'Dilacak'], rows: rows.map((v) => [v.products?.name, v.name, v.sku, Number(v.stock_qty), v.track_stock ? 'Ya' : 'Tidak']), note: 'Posisi stok saat laporan dibuka, tidak terpengaruh periode.' }
  } },
  { id: 'produksi', label: 'Produksi', build: async (from, to) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('production_orders').select('production_no,status,target_qty,hpp_unit_snapshot,created_at,finished_at,products(name)').gte('created_at', from).lt('created_at', to).order('created_at').range(a, b))
    return { headers: ['No. produksi', 'Produk', 'Status', 'Target', 'HPP per unit', 'Dibuat', 'Selesai'], money: [4], rows: rows.map((p) => [p.production_no, p.products?.name, p.status, Number(p.target_qty), p.hpp_unit_snapshot == null ? null : Number(p.hpp_unit_snapshot), dateOnly(p.created_at), p.finished_at ? dateOnly(p.finished_at) : null]) }
  } },
  { id: 'customer', label: 'Customer', build: async (from, to) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('orders').select('customer_name,customer_phone,total').gte('created_at', from).lt('created_at', to).neq('status', 'dibatalkan').range(a, b))
    const m = new Map<string, { n: string; p: string; c: number; t: number }>()
    for (const o of rows) { const x = m.get(o.customer_phone) ?? { n: o.customer_name, p: o.customer_phone, c: 0, t: 0 }; x.c++; x.t += Number(o.total); m.set(o.customer_phone, x) }
    return { headers: ['Nama', 'Telepon', 'Jumlah pesanan', 'Total belanja'], money: [3], rows: [...m.values()].sort((a, b) => b.t - a.t).map((x) => [x.n, x.p, x.c, x.t]) }
  } },
  { id: 'komplain', label: 'Komplain dan refund', build: async (from, to) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('complaints').select('category,status,created_at,orders(order_no),customer_name').gte('created_at', from).lt('created_at', to).order('created_at').range(a, b))
    return { headers: ['Tanggal', 'Pesanan', 'Pelanggan', 'Kategori', 'Status'], rows: rows.map((c) => [dateOnly(c.created_at), c.orders?.order_no, c.customer_name, String(c.category).replace(/_/g, ' '), c.status]) }
  } },
  { id: 'diskon', label: 'Diskon dan promo', build: async (from, to) => {
    const rows = await fetchAll<any>((a, b) => supabase.from('order_items').select('promo_name,price_rule,discount,orders!inner(created_at,status)').gt('discount', 0).gte('orders.created_at', from).lt('orders.created_at', to).neq('orders.status', 'dibatalkan').range(a, b))
    const m = new Map<string, { c: number; d: number }>()
    for (const r of rows) { const k = r.promo_name || r.price_rule || 'Diskon lain'; const x = m.get(k) ?? { c: 0, d: 0 }; x.c++; x.d += Number(r.discount); m.set(k, x) }
    return { headers: ['Promo atau aturan', 'Jumlah baris', 'Total diskon'], money: [2], rows: [...m.entries()].map(([k, v]) => [k, v.c, v.d]) }
  } },
]

export default function Reports() {
  const { period, ui } = usePeriod('month')
  const [id, setId] = useState(DEFS[0].id)
  const def = DEFS.find((d) => d.id === id)!
  const toast = useToast()
  const q = useQuery({ queryKey: ['report', id, period.from, period.to], queryFn: () => def.build(period.from, period.to, period.fromYmd, period.toYmd) })
  const d = q.data
  const sheet = (): Sheet => ({ title: def.label, headers: d!.headers, rows: d!.rows, widths: d!.headers.map((h) => Math.max(14, h.length + 4)) })
  const fileName = `laporan-${id}-${period.fromYmd}-${period.toYmd}`
  async function out(kind: 'pdf' | 'xlsx' | 'csv') {
    if (!d) return
    try {
      const fmt = d.money ?? []
      const s = sheet()
      if (kind === 'csv') exportCsv(fileName, s)
      else if (kind === 'xlsx') await exportXlsx(fileName, s)
      else exportPdf(fileName, { ...s, rows: s.rows.map((r) => r.map((c, i) => (fmt.includes(i) && typeof c === 'number' ? rupiah(c) : c))) }, `CIMAU SNACK, ${period.fromYmd} sampai ${period.toYmd}`)
    } catch (e) { toast.push('bad', (e as Error).message || 'Berkas gagal dibuat. Coba lagi.') }
  }
  const cols: Column<Cell[]>[] = (d?.headers ?? []).map((h, i) => ({
    key: String(i), label: h, primary: i === 0, align: d?.money?.includes(i) ? 'right' as const : undefined,
    render: (r: Cell[]) => { const v = r[i]; return v == null || v === '' ? '-' : typeof v === 'number' ? (d?.money?.includes(i) ? <span className="tabular-nums">{rupiah(v)}</span> : <span className="tabular-nums">{number(v)}</span>) : v },
  }))
  return (
    <div>
      <PageHeader title="Laporan" description="Pilih laporan dan periode, lalu unduh sebagai PDF, Excel, atau CSV." actions={ui} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-72"><Field label="Jenis laporan" htmlFor="rep"><Select id="rep" value={id} onChange={(e) => setId(e.target.value)}>{DEFS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></Field></div>
        <div className="flex flex-wrap gap-2">
          {(['pdf', 'xlsx', 'csv'] as const).map((k) => <Button key={k} variant="secondary" disabled={!d || d.rows.length === 0} icon={<Download className="h-4 w-4" />} onClick={() => out(k)}>{k === 'xlsx' ? 'Excel' : k.toUpperCase()}</Button>)}
        </div>
      </div>
      {d?.note && <p className="mb-3 text-sm text-steel">{d.note}</p>}
      {q.isError ? <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /> : q.isLoading ? <SkeletonRows /> : !d || d.rows.length === 0 ? <EmptyState title="Tidak ada data pada periode ini" message="Ganti periode atau jenis laporan." /> : <DataTable rows={d.rows.map((r, i) => Object.assign([...r], { id: i })) as never} columns={cols as never} rowKey={(r: any) => String(r.id)} />}
    </div>
  )
}
