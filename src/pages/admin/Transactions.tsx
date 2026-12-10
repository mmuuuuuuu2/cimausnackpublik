import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select, SkeletonRows, Tabs } from '@/components/ui'
import { ProofLink } from '@/components/OrderTools'
import { useAuth } from '@/lib/auth'
import { dateTime, PAYMENT_STATUS, rupiah } from '@/lib/format'
import { rpc, supabase, useAction } from '@/lib/hooks'
import { friendlyError, type Row } from '@/lib/api'

const size = 20
export default function Transactions() {
  const { can } = useAuth()
  const edit = can('transaksi', 'edit')
  const [tab, setTab] = useState<'pending' | 'all'>('pending')
  const [kind, setKind] = useState(''); const [page, setPage] = useState(0)
  const [dlg, setDlg] = useState<{ p: Row; approve: boolean } | null>(null); const [note, setNote] = useState('')
  const list = useQuery({
    queryKey: ['tx', tab, kind, page], placeholderData: (p) => p, refetchInterval: 30_000,
    queryFn: async () => {
      let q = supabase.from('payments').select('*,orders(order_no,customer_name,total,paid_total)', { count: 'exact' })
      if (tab === 'pending') q = q.eq('status', 'menunggu_verifikasi'); if (kind) q = q.eq('kind', kind)
      const { data, error, count } = await q.order('created_at', { ascending: tab !== 'pending' ? false : true }).range(page * size, page * size + size - 1)
      if (error) throw new Error(friendlyError(error))
      return { rows: (data ?? []) as Row[], total: count ?? 0 }
    },
  })
  const act = useAction(async () => {
    if (!dlg) return
    if (!dlg.approve && note.trim().length < 3) throw new Error('Isi alasan penolakan agar pelanggan tahu apa yang perlu diperbaiki.')
    await rpc('verify_payment', { p_payment: dlg.p.id, p_approve: dlg.approve, p_note: note.trim() || null })
  }, { success: dlg?.approve ? 'Pembayaran diverifikasi' : 'Pembayaran ditolak', invalidate: [['tx'], ['order'], ['crud', 'orders']], onDone: () => { setDlg(null); setNote('') } })
  return (
    <div>
      <PageHeader title="Transaksi" description="Verifikasi bukti pembayaran dan lihat seluruh pembayaran masuk." />
      <Tabs label="Filter transaksi" value={tab} onChange={(t) => { setTab(t); setPage(0) }} tabs={[{ id: 'pending', label: 'Perlu verifikasi' }, { id: 'all', label: 'Semua pembayaran' }]} />
      <div className="card overflow-hidden">
        <div className="border-b border-silver p-3"><Select aria-label="Jenis pembayaran" className="sm:w-56" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0) }}><option value="">Jenis: semua</option><option value="product">Pesanan</option><option value="shipping">Ongkos kirim</option></Select></div>
        {list.isLoading ? <SkeletonRows /> : list.isError ? <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} />
          : !list.data?.rows.length ? <EmptyState title={tab === 'pending' ? 'Tidak ada bukti yang menunggu' : 'Belum ada pembayaran'} message={tab === 'pending' ? 'Semua bukti pembayaran sudah diperiksa.' : undefined} />
          : <DataTable rows={list.data.rows} columns={[
            { key: 'o', label: 'Pesanan', primary: true, render: (r) => <span className="tabular-nums">{r.orders?.order_no}<span className="block text-xs font-normal text-steel">{r.orders?.customer_name}</span></span> },
            { key: 'k', label: 'Jenis', render: (r) => r.kind === 'shipping' ? 'Ongkir' : 'Pesanan' },
            { key: 'a', label: 'Jumlah', align: 'right', render: (r) => rupiah(r.amount) },
            { key: 'm', label: 'Metode', render: (r) => r.method ?? '-' },
            { key: 'd', label: 'Waktu', render: (r) => dateTime(r.paid_at) },
            { key: 's', label: 'Status', render: (r) => <Badge tone={PAYMENT_STATUS[r.status]?.tone}>{PAYMENT_STATUS[r.status]?.label ?? r.status}</Badge> },
            { key: 'b', label: 'Bukti', render: (r) => <ProofLink path={r.proof_path} /> },
            { key: 'x', label: 'Aksi', align: 'right', render: (r) => edit && r.status === 'menunggu_verifikasi' ? <span className="inline-flex gap-1"><Button size="sm" onClick={() => setDlg({ p: r, approve: true })}>Verifikasi</Button><Button size="sm" variant="secondary" onClick={() => setDlg({ p: r, approve: false })}>Tolak</Button></span> : null },
          ]} />}
        <Pagination page={page} pageSize={size} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
      <ConfirmDialog open={dlg !== null} onClose={() => { setDlg(null); setNote('') }} danger={dlg ? !dlg.approve : false} loading={act.isPending} confirmLabel={dlg?.approve ? 'Verifikasi pembayaran' : 'Tolak pembayaran'} title={dlg?.approve ? 'Verifikasi pembayaran?' : 'Tolak pembayaran?'} onConfirm={() => act.mutate()}
        message={dlg && <>Pembayaran <strong>{rupiah(dlg.p.amount)}</strong> untuk pesanan <strong>{dlg.p.orders?.order_no}</strong>. {dlg.approve ? 'Pastikan dana sudah masuk ke rekening.' : 'Pelanggan akan melihat alasan penolakan.'}</>}>
        <Field className="mt-3" label={dlg?.approve ? 'Catatan (opsional)' : 'Alasan penolakan'} htmlFor="vn"><Input id="vn" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </ConfirmDialog>
    </div>
  )
}
