import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, cx, DataTable, EmptyState, ErrorState, Field, Input, NumberInput, Overlay, PageHeader, Pagination, Select, SkeletonRows, Textarea } from '@/components/ui'
import { ProofLink, usePaymentMethods } from '@/components/OrderTools'
import { useAuth } from '@/lib/auth'
import { COMPLAINT_CATEGORY, dateTime, rupiah, type Tone } from '@/lib/format'
import { rpc, run, supabase, useAction } from '@/lib/hooks'
import { friendlyError, type Row } from '@/lib/api'

const ST: Record<string, Tone> = { baru: 'warn', diproses: 'info', selesai: 'ok', ditolak: 'bad' }
const RF: Record<string, { label: string; tone: Tone }> = { diajukan: { label: 'Diajukan', tone: 'warn' }, disetujui: { label: 'Disetujui', tone: 'info' }, ditolak: { label: 'Ditolak', tone: 'bad' }, dibayarkan: { label: 'Dibayarkan', tone: 'ok' } }
const size = 20

function Detail({ id }: { id: string }) {
  const { can, profile } = useAuth(); const edit = can('komplain', 'edit')
  const methods = usePaymentMethods()
  const q = useQuery({ queryKey: ['complaint', id], refetchInterval: 20_000, queryFn: async () => {
    const { data, error } = await supabase.from('complaints').select('*,orders(id,order_no,paid_total,total),complaint_messages(*),refunds(*)').eq('id', id).single()
    if (error) throw new Error(friendlyError(error)); return data as Row } })
  const [body, setBody] = useState(''); const [res, setRes] = useState<string | null>(null)
  const [amt, setAmt] = useState<number | null>(null); const [why, setWhy] = useState(''); const [method, setMethod] = useState<Record<string, string>>({})
  const inv = [['complaint', id], ['crud', 'complaints']]
  const reply = useAction(async () => { if (body.trim().length < 2) throw new Error('Tulis balasan.'); await run(supabase.from('complaint_messages').insert({ complaint_id: id, author_type: 'admin', author_id: profile?.user_id, body: body.trim() })) }, { success: 'Balasan terkirim', invalidate: inv, onDone: () => setBody('') })
  const setStatus = useAction(async (s: string) => { await run(supabase.from('complaints').update({ status: s, resolution_note: res ?? q.data?.resolution_note ?? null }).eq('id', id)) }, { success: 'Status komplain diperbarui', invalidate: inv })
  const request = useAction(async () => { if (!amt || amt <= 0) throw new Error('Isi nominal refund.'); if (why.trim().length < 3) throw new Error('Isi alasan refund.'); await run(supabase.from('refunds').insert({ order_id: q.data!.order_id, complaint_id: id, amount: amt, reason: why.trim(), requested_by: profile?.user_id })) }, { success: 'Pengajuan refund dibuat', invalidate: inv, onDone: () => { setAmt(null); setWhy('') } })
  const decide = useAction(({ r, ok }: { r: Row; ok: boolean }) => rpc('decide_refund', { p_refund: r.id, p_approve: ok }), { success: 'Keputusan refund disimpan', invalidate: [...inv, ['order']] })
  const pay = useAction((r: Row) => rpc('pay_refund', { p_refund: r.id, p_method: method[r.id] || null }), { success: 'Refund ditandai dibayarkan', invalidate: [...inv, ['order'], ['crud', 'orders']] })
  if (q.isLoading) return <SkeletonRows rows={5} />; if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  const c = q.data!; const msgs = [...(c.complaint_messages ?? [])].sort((a: Row, b: Row) => +new Date(a.created_at) - +new Date(b.created_at))
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2"><Badge tone={ST[c.status]}>{c.status}</Badge><span className="font-medium">{COMPLAINT_CATEGORY[c.category]}</span><span className="text-steel">Pesanan {c.orders?.order_no}, {c.customer_name} ({c.customer_phone})</span></div>
      {(c.attachments ?? []).length > 0 && <div className="flex flex-wrap gap-2">{c.attachments.map((a: string, i: number) => <ProofLink key={a} bucket="complaint-files" path={a} label={`Lampiran ${i + 1}`} />)}</div>}
      <ul className="space-y-2">{msgs.map((m: Row) => <li key={m.id} className={cx('max-w-[90%] rounded-ctl px-3 py-2', m.author_type === 'admin' ? 'ml-auto bg-navy text-white' : 'bg-paper')}><span className="block text-xs opacity-70">{m.author_type === 'admin' ? 'Admin' : 'Pelanggan'}, {dateTime(m.created_at)}</span>{m.body}</li>)}</ul>
      {edit && <div className="flex gap-2"><Input aria-label="Balasan" placeholder="Tulis balasan untuk pelanggan" value={body} onChange={(e) => setBody(e.target.value)} /><Button variant="secondary" loading={reply.isPending} onClick={() => reply.mutate()}>Kirim</Button></div>}
      {edit && <section className="space-y-2 rounded-card border border-silver p-3"><h3 className="text-base">Penyelesaian</h3>
        <Field label="Catatan keputusan (tampil ke pelanggan)" htmlFor="rs"><Textarea id="rs" value={res ?? c.resolution_note ?? ''} onChange={(e) => setRes(e.target.value)} /></Field>
        <div className="flex flex-wrap gap-2">{c.status === 'baru' && <Button variant="secondary" onClick={() => setStatus.mutate('diproses')}>Tandai diproses</Button>}{!['selesai', 'ditolak'].includes(c.status) && <><Button onClick={() => setStatus.mutate('selesai')}>Selesaikan</Button><Button variant="ghost" onClick={() => setStatus.mutate('ditolak')}>Tolak komplain</Button></>}{['selesai', 'ditolak'].includes(c.status) && <Button variant="secondary" onClick={() => setStatus.mutate('diproses')}>Buka kembali</Button>}</div></section>}
      <section className="space-y-2 rounded-card border border-silver p-3"><h3 className="text-base">Refund</h3>
        <ul className="space-y-2">{(c.refunds ?? []).map((r: Row) => <li key={r.id} className="rounded-ctl bg-paper p-2"><div className="flex items-center justify-between"><span className="font-semibold tabular-nums">{rupiah(r.amount)}</span><Badge tone={RF[r.status]?.tone}>{RF[r.status]?.label}</Badge></div><p className="text-slate2">{r.reason}</p>
          {edit && r.status === 'diajukan' && <div className="mt-2 flex gap-2"><Button size="sm" loading={decide.isPending} onClick={() => decide.mutate({ r, ok: true })}>Setujui</Button><Button size="sm" variant="secondary" onClick={() => decide.mutate({ r, ok: false })}>Tolak</Button></div>}
          {edit && r.status === 'disetujui' && <div className="mt-2 flex gap-2"><Select aria-label="Metode refund" value={method[r.id] ?? ''} onChange={(e) => setMethod({ ...method, [r.id]: e.target.value })}><option value="">Metode refund</option>{methods.data?.map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}</Select><Button size="sm" loading={pay.isPending} onClick={() => pay.mutate(r)}>Tandai dibayarkan</Button></div>}</li>)}</ul>
        {edit && <div className="grid gap-2 sm:grid-cols-[140px_1fr_auto]"><NumberInput aria-label="Nominal refund" placeholder="Nominal" value={amt} onChange={setAmt} /><Input aria-label="Alasan refund" placeholder="Alasan refund" value={why} onChange={(e) => setWhy(e.target.value)} /><Button variant="secondary" loading={request.isPending} onClick={() => request.mutate()}>Ajukan refund</Button></div>}
        <p className="text-xs text-steel">Dibayar pelanggan untuk pesanan ini: {rupiah(c.orders?.paid_total)}. Refund yang dibayarkan mengurangi laba bersih di laporan.</p></section>
    </div>
  )
}

export default function Complaints() {
  const [page, setPage] = useState(0); const [status, setStatus] = useState(''); const [open, setOpen] = useState<string | null>(null)
  const list = useQuery({ queryKey: ['crud', 'complaints', page, status], placeholderData: (p) => p, refetchInterval: 30_000, queryFn: async () => {
    let q = supabase.from('complaints').select('*,orders(order_no)', { count: 'exact' }); if (status) q = q.eq('status', status)
    const { data, error, count } = await q.order('created_at', { ascending: false }).range(page * size, page * size + size - 1)
    if (error) throw new Error(friendlyError(error)); return { rows: (data ?? []) as Row[], total: count ?? 0 } } })
  return (
    <div>
      <PageHeader title="Komplain" description="Keluhan pelanggan dari halaman pelacakan, beserta balasan dan refund." />
      <div className="card overflow-hidden">
        <div className="border-b border-silver p-3"><Select aria-label="Status komplain" className="sm:w-56" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}><option value="">Status: semua</option>{Object.keys(ST).map((s) => <option key={s} value={s}>{s}</option>)}</Select></div>
        {list.isLoading ? <SkeletonRows /> : list.isError ? <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} /> : !list.data?.rows.length ? <EmptyState title="Belum ada komplain" message="Komplain dari pelanggan akan muncul di sini dan di notifikasi." /> :
          <DataTable rows={list.data.rows} onRowClick={(r) => setOpen(r.id)} columns={[
            { key: 'o', label: 'Pesanan', primary: true, render: (r) => <span className="tabular-nums">{r.orders?.order_no}</span> },
            { key: 'c', label: 'Pelanggan', render: (r) => r.customer_name }, { key: 'k', label: 'Jenis', render: (r) => COMPLAINT_CATEGORY[r.category] },
            { key: 'd', label: 'Tanggal', render: (r) => dateTime(r.created_at) }, { key: 's', label: 'Status', render: (r) => <Badge tone={ST[r.status]}>{r.status}</Badge> },
          ]} />}
        <Pagination page={page} pageSize={size} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
      <Overlay open={open !== null} onClose={() => setOpen(null)} variant="drawer" wide title="Detail komplain">{open && <Detail id={open} />}</Overlay>
    </div>
  )
}
