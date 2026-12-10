import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CrudPage } from '@/components/crud'
import { SettingForm } from '@/components/SettingForm'
import { Badge, Button, DataTable, EmptyState, ErrorState, Field, Input, Notice, PageHeader, Select, Skeleton, SkeletonRows, Tabs, useToast } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { dateTime, rupiah } from '@/lib/format'
import { rpc } from '@/lib/api'
import { run, supabase } from '@/lib/db'

type Tab = 'pembayaran' | 'harga' | 'dp' | 'invoice' | 'pengiriman' | 'website' | 'pengguna' | 'log'

const FEE_TYPES = [{ value: 'fixed', label: 'Nominal tetap (Rp)' }, { value: 'percent', label: 'Persen (%)' }]
const KINDS = [{ value: 'bank', label: 'Transfer bank' }, { value: 'ewallet', label: 'E-wallet' }, { value: 'qris', label: 'QRIS' }, { value: 'cash', label: 'Tunai' }]
const ROLE_LABEL: Record<string, string> = { owner: 'Owner', admin: 'Admin', staff: 'Staf' }
const MODULES: [string, string][] = [['dashboard', 'Dashboard'], ['produk', 'Produk'], ['kategori', 'Kategori'], ['pesanan', 'Pesanan'], ['transaksi', 'Transaksi'], ['stok', 'Stok'], ['produksi', 'Produksi'], ['supplier', 'Supplier'], ['pembelian', 'Pembelian'], ['customer', 'Customer'], ['pengiriman', 'Pengiriman'], ['komplain', 'Komplain'], ['keuangan', 'Keuangan'], ['laporan', 'Laporan'], ['konten', 'Konten website'], ['pengaturan', 'Pengaturan'], ['pengguna', 'Pengguna dan peran']]

function PaymentMethods() {
  return <CrudPage module="pengaturan" table="payment_methods" title="Metode pembayaran" singular="Metode pembayaran" description="Biaya tambahan pembayaran dihitung dari harga produk dan ongkos kirim, dan ditampilkan ke pelanggan sebelum pesanan dibuat."
    orderBy={[{ column: 'sort_order' }, { column: 'name' }]} searchColumns={['name']} deletable defaults={{ kind: 'bank', is_active: true, show_to_customer: true, product_fee_type: 'fixed', product_fee_value: 0, shipping_fee_type: 'fixed', shipping_fee_value: 0, min_fee: 0, sort_order: 0 }}
    columns={[
      { key: 'n', label: 'Nama', primary: true, render: (r) => r.name },
      { key: 'k', label: 'Jenis', render: (r) => KINDS.find((k) => k.value === r.kind)?.label ?? r.kind },
      { key: 'f', label: 'Biaya tambahan', render: (r) => (Number(r.product_fee_value) > 0 ? (r.product_fee_type === 'percent' ? `${r.product_fee_value}%` : rupiah(r.product_fee_value)) : 'Tidak ada') },
      { key: 's', label: 'Status', render: (r) => <span className="flex gap-1"><Badge tone={r.is_active ? 'ok' : 'neutral'}>{r.is_active ? 'Aktif' : 'Nonaktif'}</Badge>{!r.show_to_customer && <Badge tone="info">Admin saja</Badge>}</span> },
    ]}
    fields={[
      { key: 'name', label: 'Nama metode', type: 'text', required: true, half: true, maxLength: 80 },
      { key: 'kind', label: 'Jenis', type: 'select', required: true, half: true, options: KINDS },
      { key: 'account_name', label: 'Atas nama', type: 'text', half: true },
      { key: 'account_number', label: 'Nomor rekening atau akun', type: 'text', half: true },
      { key: 'instructions', label: 'Petunjuk pembayaran', type: 'textarea', maxLength: 500 },
      { key: 'qris_path', label: 'Gambar QRIS resmi', type: 'image', folder: 'qris', hint: 'Unggah QRIS asli dari penyedia. Sistem tidak membuat QRIS.' },
      { key: 'product_fee_type', label: 'Biaya tambahan untuk produk', type: 'select', required: true, half: true, options: FEE_TYPES },
      { key: 'product_fee_value', label: 'Nilai biaya produk', type: 'number', min: 0, half: true, hint: 'Rupiah atau persen sesuai pilihan di kiri.' },
      { key: 'shipping_fee_type', label: 'Biaya tambahan untuk ongkir', type: 'select', required: true, half: true, options: FEE_TYPES },
      { key: 'shipping_fee_value', label: 'Nilai biaya ongkir', type: 'number', min: 0, half: true },
      { key: 'min_fee', label: 'Biaya minimum (Rp)', type: 'money', min: 0, half: true },
      { key: 'max_fee', label: 'Biaya maksimum (Rp)', type: 'money', min: 0, half: true, hint: 'Kosongkan bila tanpa batas.' },
      { key: 'note', label: 'Catatan untuk pelanggan', type: 'text', maxLength: 200 },
      { key: 'sort_order', label: 'Urutan', type: 'number', half: true },
      { key: 'is_active', label: 'Aktif', type: 'bool' },
      { key: 'show_to_customer', label: 'Tampilkan ke pelanggan di checkout', type: 'bool' },
    ]} />
}

const lines = (a: unknown) => (Array.isArray(a) ? a.join('\n') : '')
const toLines = (s: unknown) => String(s ?? '').split('\n').map((x) => x.trim()).filter(Boolean)

function Users() {
  const { profile } = useAuth(); const qc = useQueryClient(); const toast = useToast()
  const isOwner = profile?.role === 'owner'
  const users = useQuery({ queryKey: ['admin_users'], queryFn: () => run<any[]>(supabase.from('admin_users').select('user_id,email,full_name,role,is_active,created_at').order('created_at')) })
  const perms = useQuery({ queryKey: ['role_permissions'], queryFn: () => run<any[]>(supabase.from('role_permissions').select('*')) })
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [role, setRole] = useState('admin')
  const link = useMutation({
    mutationFn: () => rpc('owner_link_admin', { p_email: email.trim(), p_role: role, p_name: name.trim() || null }),
    onSuccess: () => { toast.push('ok', 'Pengguna ditambahkan.'); setEmail(''); setName(''); qc.invalidateQueries({ queryKey: ['admin_users'] }) }, onError: (e: Error) => toast.push('bad', e.message),
  })
  const upd = useMutation({
    mutationFn: (v: { id: string; patch: Record<string, unknown> }) => run(supabase.from('admin_users').update(v.patch).eq('user_id', v.id).select('user_id').single()),
    onSuccess: () => { toast.push('ok', 'Perubahan disimpan.'); qc.invalidateQueries({ queryKey: ['admin_users'] }) }, onError: (e: Error) => toast.push('bad', e.message),
  })
  const toggle = useMutation({
    mutationFn: (v: { role: string; module: string; field: 'can_view' | 'can_edit'; value: boolean }) => {
      const cur = perms.data?.find((p) => p.role === v.role && p.module === v.module) ?? { can_view: false, can_edit: false }
      const next = { ...cur, [v.field]: v.value }; if (v.field === 'can_edit' && v.value) next.can_view = true; if (v.field === 'can_view' && !v.value) next.can_edit = false
      return run(supabase.from('role_permissions').upsert({ role: v.role, module: v.module, can_view: next.can_view, can_edit: next.can_edit }))
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['role_permissions'] }), onError: (e: Error) => toast.push('bad', e.message),
  })
  if (users.isError) return <ErrorState message={(users.error as Error).message} onRetry={() => users.refetch()} />
  return (
    <div className="space-y-6">
      <section aria-labelledby="usr"><h2 id="usr" className="mb-2 text-lg">Pengguna</h2>
        {users.isLoading ? <SkeletonRows rows={3} /> : <DataTable rows={(users.data ?? []).map((u) => ({ ...u, id: u.user_id }))} columns={[
          { key: 'e', label: 'Email', primary: true, render: (u) => <>{u.email}{u.user_id === profile?.user_id && <span className="ml-2 text-xs text-steel">(Anda)</span>}</> },
          { key: 'n', label: 'Nama', render: (u) => u.full_name || '-' },
          { key: 'r', label: 'Peran', render: (u) => isOwner && u.user_id !== profile?.user_id ? (
            <Select aria-label={`Peran ${u.email}`} value={u.role} onChange={(e) => upd.mutate({ id: u.user_id, patch: { role: e.target.value } })}>{Object.entries(ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>) : ROLE_LABEL[u.role] },
          { key: 'a', label: 'Status', render: (u) => isOwner && u.user_id !== profile?.user_id ? (
            <Button variant="secondary" size="sm" onClick={() => upd.mutate({ id: u.user_id, patch: { is_active: !u.is_active } })}>{u.is_active ? 'Nonaktifkan' : 'Aktifkan'}</Button>) : <Badge tone={u.is_active ? 'ok' : 'neutral'}>{u.is_active ? 'Aktif' : 'Nonaktif'}</Badge> },
        ]} />}
      </section>
      {isOwner ? (
        <section aria-labelledby="tam" className="card max-w-3xl space-y-3 p-4"><h2 id="tam" className="text-lg">Tambah pengguna</h2>
          <Notice tone="info">Buat akun lebih dulu di Supabase, Authentication, Users (email dan PIN 6 digit). Setelah itu hubungkan akun tersebut ke peran di sini. Pendaftaran publik tidak tersedia.</Notice>
          <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); if (email.includes('@')) link.mutate(); else toast.push('bad', 'Isi email akun yang valid.') }}>
            <Field label="Email akun" htmlFor="ue"><Input id="ue" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
            <Field label="Nama" htmlFor="un"><Input id="un" value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Peran" htmlFor="ur"><Select id="ur" value={role} onChange={(e) => setRole(e.target.value)}>{Object.entries(ROLE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></Field>
            <div className="sm:col-span-3 flex justify-end"><Button type="submit" loading={link.isPending}>Hubungkan akun</Button></div>
          </form>
        </section>
      ) : <Notice tone="info">Hanya Owner yang bisa menambah pengguna atau mengubah peran.</Notice>}
      <section aria-labelledby="hak"><h2 id="hak" className="mb-1 text-lg">Hak akses per peran</h2>
        <p className="mb-2 text-sm text-steel">Owner selalu punya akses penuh. Lihat berarti boleh membuka menu, Ubah berarti boleh menyimpan perubahan.</p>
        {perms.isLoading ? <Skeleton className="h-40 w-full" /> : (
          <div className="scroll-x card"><table className="w-full min-w-[520px] text-sm"><thead className="border-b border-silver text-left text-xs text-steel"><tr><th className="p-2">Menu</th><th className="p-2">Admin lihat</th><th className="p-2">Admin ubah</th><th className="p-2">Staf lihat</th><th className="p-2">Staf ubah</th></tr></thead>
            <tbody>{MODULES.map(([m, l]) => (
              <tr key={m} className="border-b border-silver/60 last:border-0"><th scope="row" className="p-2 text-left font-normal">{l}</th>
                {(['admin', 'staff'] as const).flatMap((r) => (['can_view', 'can_edit'] as const).map((f) => {
                  const on = Boolean(perms.data?.find((p) => p.role === r && p.module === m)?.[f])
                  return <td key={r + f} className="p-2"><input type="checkbox" className="h-5 w-5 accent-[#E8912D]" checked={on} disabled={!isOwner || toggle.isPending} aria-label={`${ROLE_LABEL[r]} ${f === 'can_view' ? 'boleh lihat' : 'boleh ubah'} ${l}`} onChange={(e) => toggle.mutate({ role: r, module: m, field: f, value: e.target.checked })} /></td>
                }))}</tr>))}</tbody></table></div>)}
      </section>
    </div>
  )
}

function ActivityLog() {
  const q = useQuery({ queryKey: ['activity_logs'], queryFn: () => run<any[]>(supabase.from('activity_logs').select('id,created_at,actor_email,action,summary,table_name').order('id', { ascending: false }).limit(150)) })
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  if (q.isLoading) return <SkeletonRows />
  if (!q.data?.length) return <EmptyState title="Belum ada aktivitas tercatat" message="Perubahan data penting akan tercatat otomatis di sini." />
  return <><p className="mb-2 text-sm text-steel">150 aktivitas terbaru.</p><DataTable rows={q.data} columns={[
    { key: 'w', label: 'Waktu', primary: true, render: (r) => dateTime(r.created_at) },
    { key: 'a', label: 'Pelaku', render: (r) => r.actor_email ?? 'sistem' },
    { key: 'k', label: 'Aktivitas', render: (r) => r.summary || `${r.action} ${r.table_name ?? ''}` },
  ]} /></>
}

export default function Settings() {
  const { can } = useAuth()
  const ro = !can('pengaturan', 'edit')
  const [tab, setTab] = useState<Tab>('pembayaran')
  const tabs: { id: Tab; label: string }[] = [{ id: 'pembayaran', label: 'Pembayaran' }, { id: 'harga', label: 'Aturan harga' }, { id: 'dp', label: 'DP' }, { id: 'invoice', label: 'Invoice' }, { id: 'pengiriman', label: 'Pengiriman' }, { id: 'website', label: 'Status website' }, { id: 'pengguna', label: 'Pengguna dan peran' }, { id: 'log', label: 'Log aktivitas' }]
  return (
    <div>
      <PageHeader title="Pengaturan" description="Aturan bisnis yang dipakai server saat menghitung harga, DP, dan invoice." />
      {ro && <div className="mb-4"><Notice tone="info">Peran Anda hanya bisa melihat pengaturan.</Notice></div>}
      <Tabs<Tab> label="Bagian pengaturan" value={tab} onChange={setTab} tabs={tabs} />
      {tab === 'pembayaran' && <PaymentMethods />}
      {tab === 'harga' && <SettingForm settingKey="pricing_rules" readOnly={ro} defaults={{ promo_mode: 'best_only', promo_on_tier: true, promo_on_special: false, admin_adjust_limit: 50000, admin_refund_limit: 0 }}
        fields={[
          { key: 'promo_mode', label: 'Jika ada beberapa promo', type: 'select', required: true, options: [{ value: 'best_only', label: 'Pakai promo terbaik saja' }, { value: 'stack', label: 'Promo boleh digabung' }] },
          { key: 'promo_on_tier', label: 'Promo boleh dipakai di harga bertingkat', type: 'bool' },
          { key: 'promo_on_special', label: 'Promo boleh dipakai di harga khusus pelanggan', type: 'bool' },
          { key: 'admin_adjust_limit', label: 'Batas penyesuaian harga oleh Admin (Rp)', type: 'money', min: 0, half: true, hint: 'Di atas batas ini perlu persetujuan Owner.' },
          { key: 'admin_refund_limit', label: 'Batas refund tanpa Owner (Rp)', type: 'money', min: 0, half: true, hint: '0 berarti semua refund perlu Owner.' },
        ]} />}
      {tab === 'dp' && <SettingForm settingKey="dp_rule" readOnly={ro} defaults={{ enabled: true, percent: 50, min_amount: 0 }}
        fields={[
          { key: 'enabled', label: 'Izinkan pelanggan membayar DP', type: 'bool' },
          { key: 'percent', label: 'Persentase DP', type: 'number', min: 1, max: 99, half: true, hint: 'Dari total pesanan termasuk biaya tambahan pembayaran.' },
          { key: 'min_amount', label: 'DP minimum (Rp)', type: 'money', min: 0, half: true },
        ]} />}
      {tab === 'invoice' && <SettingForm settingKey="invoice" readOnly={ro} defaults={{ prefix: 'INV', shipping_prefix: 'SHP', pad: 4, issuer: 'CIMAU SNACK', address: '', payment_terms: '', notes: ['Harga belum termasuk ongkos kirim.'], shipping_notes: [] }}
        transformIn={(v) => ({ ...v, notes: lines(v.notes), shipping_notes: lines(v.shipping_notes) })} transformOut={(v) => ({ ...v, notes: toLines(v.notes), shipping_notes: toLines(v.shipping_notes) })}
        fields={[
          { key: 'issuer', label: 'Nama penerbit', type: 'text', required: true, half: true },
          { key: 'prefix', label: 'Awalan invoice produk', type: 'text', required: true, half: true, maxLength: 8 },
          { key: 'shipping_prefix', label: 'Awalan invoice pengiriman', type: 'text', required: true, half: true, maxLength: 8 },
          { key: 'pad', label: 'Jumlah digit nomor urut', type: 'number', min: 3, max: 8, half: true },
          { key: 'address', label: 'Alamat di invoice', type: 'textarea', maxLength: 300 },
          { key: 'payment_terms', label: 'Ketentuan pembayaran', type: 'textarea', maxLength: 400 },
          { key: 'notes', label: 'Catatan Penting, invoice produk', type: 'textarea', hint: 'Satu catatan per baris. Kalimat "Harga belum termasuk ongkos kirim." selalu dicetak.' },
          { key: 'shipping_notes', label: 'Catatan, invoice pengiriman', type: 'textarea', hint: 'Satu catatan per baris.' },
        ]} />}
      {tab === 'pengiriman' && (
        <div className="space-y-5">
          <SettingForm settingKey="delivery_public" readOnly={ro} defaults={{ pickup_enabled: false, pickup_note: '', shipping_note: '' }}
            fields={[
              { key: 'pickup_enabled', label: 'Izinkan ambil sendiri (pickup)', type: 'bool' },
              { key: 'pickup_note', label: 'Petunjuk pickup', type: 'textarea', maxLength: 300 },
              { key: 'shipping_note', label: 'Catatan ongkos kirim untuk pelanggan', type: 'textarea', maxLength: 300 },
            ]} />
          <SettingForm settingKey="shipping" readOnly={ro} defaults={{ origin_address: '', couriers: ['JNE', 'J&T', 'SiCepat'] }}
            transformIn={(v) => ({ ...v, couriers: lines(v.couriers) })} transformOut={(v) => ({ ...v, couriers: toLines(v.couriers) })}
            fields={[
              { key: 'origin_address', label: 'Alamat asal pengiriman', type: 'textarea', maxLength: 300 },
              { key: 'couriers', label: 'Daftar kurir', type: 'textarea', hint: 'Satu kurir per baris.' },
            ]} />
        </div>)}
      {tab === 'website' && <SettingForm settingKey="website" readOnly={ro} defaults={{ status: 'aktif', closed_title: '', closed_message: '', reopen_estimate: '' }}
        intro={<Notice tone="warn">Saat ditutup, pelanggan masih bisa melihat katalog dan melacak pesanan, tetapi tidak bisa membuat pesanan baru. Server menolak pesanan baru juga.</Notice>}
        fields={[
          { key: 'status', label: 'Status pemesanan', type: 'select', required: true, options: [{ value: 'aktif', label: 'Terbuka' }, { value: 'ditutup', label: 'Ditutup' }] },
          { key: 'closed_title', label: 'Judul saat ditutup', type: 'text' },
          { key: 'closed_message', label: 'Pesan saat ditutup', type: 'textarea', maxLength: 400 },
          { key: 'reopen_estimate', label: 'Perkiraan dibuka kembali', type: 'text', hint: 'Contoh: Senin, 15 Desember.' },
        ]} />}
      {tab === 'pengguna' && <Users />}
      {tab === 'log' && <ActivityLog />}
    </div>
  )
}
