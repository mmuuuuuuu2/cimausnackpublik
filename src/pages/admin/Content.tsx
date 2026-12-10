import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { CrudPage } from '@/components/crud'
import { SettingForm } from '@/components/SettingForm'
import { Badge, Button, ConfirmDialog, EmptyState, ErrorState, Field, Input, Notice, PageHeader, Skeleton, Tabs, Textarea, useToast } from '@/components/ui'
import { useSaveSetting, useSetting } from '@/lib/settings'
import { useAuth } from '@/lib/auth'
import { dateTime } from '@/lib/format'
import { rpc } from '@/lib/api'
import { run, supabase } from '@/lib/db'
import { publicUrl, type Bucket } from '@/lib/supabase'

const PLACEMENT = [['semua', 'Semua halaman'], ['katalog', 'Katalog'], ['produk', 'Halaman produk'], ['keranjang', 'Keranjang'], ['checkout', 'Checkout']].map(([value, label]) => ({ value, label }))
type Tab = 'banner' | 'pengumuman' | 'identitas' | 'logo' | 'kebijakan' | 'media'

function Banners() {
  return <CrudPage module="konten" table="banners" title="Banner" singular="Banner" description="Banner utama di halaman katalog. Banner dengan urutan terkecil tampil lebih dulu."
    orderBy={[{ column: 'sort_order' }, { column: 'created_at', ascending: false }]} searchColumns={['title']} deletable defaults={{ is_active: true, sort_order: 0 }}
    columns={[
      { key: 't', label: 'Judul', primary: true, render: (r) => r.title || '(tanpa judul)' },
      { key: 's', label: 'Jadwal', hideOnMobile: true, render: (r) => (r.starts_at || r.ends_at ? `${r.starts_at ? dateTime(r.starts_at) : 'sekarang'} s.d. ${r.ends_at ? dateTime(r.ends_at) : 'tanpa batas'}` : 'Selalu tampil') },
      { key: 'a', label: 'Status', render: (r) => <Badge tone={r.is_active ? 'ok' : 'neutral'}>{r.is_active ? 'Aktif' : 'Nonaktif'}</Badge> },
    ]}
    fields={[
      { key: 'title', label: 'Judul', type: 'text', maxLength: 120 },
      { key: 'subtitle', label: 'Teks pendukung', type: 'textarea', maxLength: 240 },
      { key: 'button_label', label: 'Tulisan tombol', type: 'text', half: true, maxLength: 40 },
      { key: 'button_link', label: 'Tautan tombol', type: 'text', half: true, hint: 'Contoh: /katalog atau https://...' },
      { key: 'desktop_path', label: 'Gambar desktop (3:1)', type: 'image', folder: 'banner', aspect: 3 },
      { key: 'mobile_path', label: 'Gambar ponsel (4:5)', type: 'image', folder: 'banner', aspect: 0.8 },
      { key: 'starts_at', label: 'Mulai tampil', type: 'datetime', half: true },
      { key: 'ends_at', label: 'Selesai tampil', type: 'datetime', half: true },
      { key: 'sort_order', label: 'Urutan', type: 'number', half: true },
      { key: 'is_active', label: 'Aktif', type: 'bool' },
    ]} />
}

function Announcements() {
  return <CrudPage module="konten" table="announcements" title="Pengumuman" singular="Pengumuman" description="Pesan singkat di bagian atas halaman pelanggan, misalnya libur atau batas pemesanan."
    orderBy={[{ column: 'created_at', ascending: false }]} searchColumns={['title']} deletable defaults={{ is_active: true, placement: 'semua' }}
    columns={[
      { key: 't', label: 'Judul', primary: true, render: (r) => r.title },
      { key: 'p', label: 'Tampil di', render: (r) => PLACEMENT.find((p) => p.value === r.placement)?.label ?? r.placement },
      { key: 'a', label: 'Status', render: (r) => <Badge tone={r.is_active ? 'ok' : 'neutral'}>{r.is_active ? 'Aktif' : 'Nonaktif'}</Badge> },
    ]}
    fields={[
      { key: 'title', label: 'Judul', type: 'text', required: true, maxLength: 120 },
      { key: 'body', label: 'Isi', type: 'textarea', maxLength: 400 },
      { key: 'placement', label: 'Tampil di', type: 'select', required: true, options: PLACEMENT, half: true },
      { key: 'image_path', label: 'Gambar (opsional)', type: 'image', folder: 'pengumuman' },
      { key: 'starts_at', label: 'Mulai tampil', type: 'datetime', half: true },
      { key: 'ends_at', label: 'Selesai tampil', type: 'datetime', half: true },
      { key: 'is_active', label: 'Aktif', type: 'bool' },
    ]} />
}

const IDENTITY_DEFAULTS = { name: '', tagline: '', contact_name: '', description: '', whatsapp: '', email: '', address: '', hours: '', instagram: '', tiktok: '', facebook: '' }

function Policies({ readOnly }: { readOnly: boolean }) {
  const q = useSetting('policies', { sections: [] as { title: string; body: string }[] })
  const save = useSaveSetting('policies')
  const toast = useToast()
  const [secs, setSecs] = useState<{ title: string; body: string }[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [del, setDel] = useState<number | null>(null)
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  if (!q.data) return <Skeleton className="h-40 w-full" />
  const list = secs ?? q.data.sections
  const set = (i: number, k: 'title' | 'body', v: string) => setSecs(list.map((s, j) => (j === i ? { ...s, [k]: v } : s)))
  async function submit() {
    if (list.some((s) => !s.title.trim() || !s.body.trim())) { toast.push('bad', 'Isi judul dan teks setiap bagian, atau hapus bagian yang kosong.'); return }
    setBusy(true)
    try { await save({ sections: list.map((s) => ({ title: s.title.trim(), body: s.body.trim() })) }); setSecs(null); toast.push('ok', 'Kebijakan disimpan.') }
    catch (e) { toast.push('bad', (e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="max-w-3xl space-y-3">
      <p className="text-sm text-steel">Bagian ini tampil di halaman Kebijakan untuk pelanggan.</p>
      {list.length === 0 && <EmptyState title="Belum ada bagian kebijakan" message="Tambahkan bagian pertama, misalnya Pengembalian barang." />}
      {list.map((s, i) => (
        <div key={i} className="card space-y-3 p-4">
          <Field label="Judul bagian" htmlFor={`pt${i}`}><Input id={`pt${i}`} value={s.title} disabled={readOnly} maxLength={100} onChange={(e) => set(i, 'title', e.target.value)} /></Field>
          <Field label="Isi" htmlFor={`pb${i}`}><Textarea id={`pb${i}`} rows={4} value={s.body} disabled={readOnly} maxLength={1500} onChange={(e) => set(i, 'body', e.target.value)} /></Field>
          {!readOnly && <Button variant="ghost" size="sm" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDel(i)}>Hapus bagian</Button>}
        </div>
      ))}
      {!readOnly && <div className="flex flex-wrap justify-between gap-2"><Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => setSecs([...list, { title: '', body: '' }])}>Tambah bagian</Button><Button loading={busy} disabled={secs === null} onClick={submit}>Simpan kebijakan</Button></div>}
      <ConfirmDialog open={del !== null} message="" title="Hapus bagian ini?" confirmLabel="Hapus bagian" danger onClose={() => setDel(null)} onConfirm={() => { setSecs(list.filter((_, j) => j !== del)); setDel(null) }}>
        Bagian dihapus dari daftar. Perubahan baru berlaku untuk pelanggan setelah Anda menekan Simpan kebijakan.
      </ConfirmDialog>
    </div>
  )
}

interface Media { id: string; bucket: Bucket; path: string; file_name: string | null; mime_type: string | null; size_bytes: number | null; created_at: string }

function MediaLibrary({ readOnly }: { readOnly: boolean }) {
  const qc = useQueryClient(); const toast = useToast()
  const [target, setTarget] = useState<Media | null>(null)
  const [usage, setUsage] = useState<{ where: string; count: number }[] | null>(null)
  const q = useQuery({ queryKey: ['media_assets'], queryFn: () => run<Media[]>(supabase.from('media_assets').select('*').eq('bucket', 'public-assets').eq('kind', 'image').order('created_at', { ascending: false }).limit(200)) })
  const check = useMutation({
    mutationFn: (m: Media) => rpc<{ where: string; count: number }[]>('media_usage', { p_path: m.path }),
    onSuccess: (u) => setUsage(u), onError: (e: Error) => { toast.push('bad', e.message); setTarget(null) },
  })
  const remove = useMutation({
    mutationFn: async (m: Media) => {
      const { error } = await supabase.storage.from(m.bucket).remove([m.path]); if (error) throw new Error('Berkas belum terhapus dari penyimpanan. Coba lagi.')
      await run(supabase.from('media_assets').delete().eq('id', m.id))
    },
    onSuccess: () => { toast.push('ok', 'Gambar dihapus.'); setTarget(null); setUsage(null); qc.invalidateQueries({ queryKey: ['media_assets'] }) },
    onError: (e: Error) => toast.push('bad', e.message),
  })
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  return (
    <div>
      <p className="mb-3 text-sm text-steel">Semua gambar yang pernah diunggah lewat panel ini. Sebelum dihapus, sistem memeriksa apakah gambar masih dipakai.</p>
      {q.isLoading ? <Skeleton className="h-40 w-full" /> : !q.data?.length ? <EmptyState title="Media library masih kosong" message="Gambar yang Anda unggah di produk, banner, atau pengaturan akan muncul di sini." /> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {q.data.map((m) => (
            <li key={m.id} className="card overflow-hidden">
              <img src={publicUrl(m.path, m.bucket) ?? ''} alt={m.file_name ?? 'Gambar unggahan'} width={240} height={240} loading="lazy" className="aspect-square w-full object-cover" />
              <div className="p-2"><p className="truncate text-xs text-slate2" title={m.file_name ?? m.path}>{m.file_name ?? m.path.split('/').pop()}</p><p className="text-xs text-steel">{dateTime(m.created_at)}</p>
                {!readOnly && <Button variant="ghost" size="sm" className="mt-1" loading={check.isPending && target?.id === m.id} onClick={() => { setTarget(m); setUsage(null); check.mutate(m) }}>Hapus</Button>}</div>
            </li>))}
        </ul>)}
      <ConfirmDialog open={!!target && usage !== null} title={usage && usage.length ? 'Gambar masih dipakai' : 'Hapus gambar ini?'} confirmLabel={usage && usage.length ? 'Tetap hapus' : 'Hapus gambar'} danger loading={remove.isPending} message=""
        onClose={() => { setTarget(null); setUsage(null) }} onConfirm={() => target && remove.mutate(target)}>
        {usage && usage.length > 0 ? (<><Notice tone="warn">Dipakai di: {usage.map((u) => `${u.where} (${u.count})`).join(', ')}. Menghapus akan membuat gambar di tempat itu kosong.</Notice></>) : 'Gambar tidak dipakai di mana pun. Penghapusan tidak bisa dibatalkan.'}
      </ConfirmDialog>
    </div>
  )
}

export default function Content() {
  const { can } = useAuth()
  const readOnly = !can('konten', 'edit')
  const [tab, setTab] = useState<Tab>('banner')
  return (
    <div>
      <PageHeader title="Konten website" description="Atur tampilan website pelanggan tanpa mengubah kode." />
      {readOnly && <div className="mb-4"><Notice tone="info">Peran Anda hanya bisa melihat konten. Perubahan dilakukan oleh Owner atau Admin.</Notice></div>}
      <Tabs<Tab> label="Bagian konten" value={tab} onChange={setTab} tabs={[{ id: 'banner', label: 'Banner' }, { id: 'pengumuman', label: 'Pengumuman' }, { id: 'identitas', label: 'Identitas bisnis' }, { id: 'logo', label: 'Logo dan ikon' }, { id: 'kebijakan', label: 'Kebijakan' }, { id: 'media', label: 'Media library' }]} />
      {tab === 'banner' && <Banners />}
      {tab === 'pengumuman' && <Announcements />}
      {tab === 'identitas' && <SettingForm settingKey="identity" defaults={IDENTITY_DEFAULTS} readOnly={readOnly} fields={[
        { key: 'name', label: 'Nama bisnis', type: 'text', required: true, half: true },
        { key: 'tagline', label: 'Slogan', type: 'text', half: true },
        { key: 'description', label: 'Deskripsi singkat', type: 'textarea', maxLength: 400 },
        { key: 'contact_name', label: 'Nama kontak', type: 'text', half: true },
        { key: 'whatsapp', label: 'WhatsApp', type: 'tel', half: true, hint: 'Format 08... atau 62...' },
        { key: 'email', label: 'Email', type: 'email', half: true },
        { key: 'hours', label: 'Jam layanan', type: 'text', half: true },
        { key: 'address', label: 'Alamat', type: 'textarea', maxLength: 300 },
        { key: 'instagram', label: 'Instagram', type: 'text', half: true, hint: 'Nama akun atau tautan.' },
        { key: 'tiktok', label: 'TikTok', type: 'text', half: true },
        { key: 'facebook', label: 'Facebook', type: 'text', half: true },
      ]} />}
      {tab === 'logo' && <SettingForm settingKey="assets" readOnly={readOnly} defaults={{ logo_header_path: null, logo_footer_path: null, favicon_path: null, logo_invoice_path: null }}
        intro={<p className="text-sm text-steel">Unggah logo resmi CIMAU SNACK. Jika dikosongkan, website memakai logo bawaan dari berkas aset resmi.</p>}
        fields={[
          { key: 'logo_header_path', label: 'Logo header website', type: 'image', folder: 'logo', half: true },
          { key: 'logo_footer_path', label: 'Logo footer', type: 'image', folder: 'logo', half: true },
          { key: 'logo_invoice_path', label: 'Logo invoice', type: 'image', folder: 'logo', half: true },
          { key: 'favicon_path', label: 'Ikon tab browser', type: 'image', folder: 'logo', aspect: 1, half: true },
        ]} />}
      {tab === 'kebijakan' && <Policies readOnly={readOnly} />}
      {tab === 'media' && <MediaLibrary readOnly={readOnly} />}
    </div>
  )
}
