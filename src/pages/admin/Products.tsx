import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Plus, Star, Trash2 } from 'lucide-react'
import { CrudPage, FieldInput, RecordForm, validateFields, type FieldDef } from '@/components/crud'
import { ImageField } from '@/components/ImageField'
import { Badge, Button, Checkbox, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, IconButton, Input, Notice, NumberInput, Overlay, PageHeader, Pagination, Select, SkeletonRows, Tabs, useToast } from '@/components/ui'
import { useAuth } from '@/lib/auth'
import { CUSTOMER_GROUP, number, rupiah, slugify } from '@/lib/format'
import { publicUrl } from '@/lib/supabase'
import { likeEscape, run, supabase, useAction, useTable } from '@/lib/hooks'
import type { Row } from '@/lib/api'

const INFO: FieldDef[] = [
  { key: 'name', label: 'Nama produk', type: 'text', required: true, half: true },
  { key: 'slug', label: 'Slug', type: 'slug', required: true, slugFrom: 'name', half: true },
  { key: 'sku', label: 'SKU (opsional)', type: 'text', half: true },
  { key: 'category_id', label: 'Kategori', type: 'select', half: true },
  { key: 'short_description', label: 'Deskripsi singkat', type: 'text', maxLength: 160 },
  { key: 'description', label: 'Deskripsi lengkap', type: 'textarea' },
  { key: 'base_price', label: 'Harga normal per satuan', type: 'money', required: true, min: 0, half: true, hint: 'Dipakai bila varian tidak punya harga sendiri.' },
  { key: 'unit', label: 'Satuan', type: 'text', required: true, half: true },
  { key: 'weight_grams', label: 'Berat per satuan (gram)', type: 'number', min: 0, half: true },
  { key: 'sort_order', label: 'Urutan tampil', type: 'number', half: true },
  { key: 'is_available', label: 'Tersedia untuk dipesan', type: 'bool' },
  { key: 'is_published', label: 'Tampil di website', type: 'bool', hint: 'Produk harus punya minimal satu varian aktif agar bisa dipesan.' },
  { key: 'is_featured', label: 'Tampilkan sebagai pilihan unggulan', type: 'bool' },
  { key: 'internal_note', label: 'Catatan internal', type: 'textarea', hint: 'Tidak pernah tampil di website.' },
]

function Variants({ product, editable }: { product: Row; editable: boolean }) {
  const q = useTable('product_variants', { eq: ['product_id', product.id], order: 'sort_order' })
  const inv = [['table', 'product_variants'], ['crud', 'products']]
  const [draft, setDraft] = useState<Row | null>(null)
  const save = useAction(async (v: Row) => {
    const body = { name: v.name, sku: v.sku || null, price: v.price ?? null, weight_grams: v.weight_grams ?? null, track_stock: Boolean(v.track_stock), is_available: v.is_available !== false, sort_order: v.sort_order ?? 0 }
    if (v.id) await run(supabase.from('product_variants').update(body).eq('id', v.id))
    else await run(supabase.from('product_variants').insert({ ...body, product_id: product.id }))
  }, { success: 'Varian disimpan', invalidate: inv, onDone: () => setDraft(null) })
  const archive = useAction(async (v: Row) => {
    const active = (q.data ?? []).filter((x) => !x.is_archived)
    if (!v.is_archived && active.length <= 1) throw new Error('Produk harus punya minimal satu varian aktif.')
    await run(supabase.from('product_variants').update({ is_archived: !v.is_archived }).eq('id', v.id))
  }, { success: 'Varian diperbarui', invalidate: inv })
  const fields: FieldDef[] = [
    { key: 'name', label: 'Nama varian', type: 'text', required: true, half: true }, { key: 'sku', label: 'SKU', type: 'text', half: true },
    { key: 'price', label: 'Harga (kosongkan untuk memakai harga normal)', type: 'money', half: true }, { key: 'weight_grams', label: 'Berat (gram)', type: 'number', half: true },
    { key: 'track_stock', label: 'Lacak stok barang jadi', type: 'bool', hint: 'Bila aktif, pesanan tidak bisa melebihi stok. Stok diubah lewat menu Stok atau Produksi.' },
    { key: 'is_available', label: 'Tersedia untuk dipesan', type: 'bool' },
  ]
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between"><p className="text-sm text-steel">Setiap produk memiliki minimal satu varian.</p>{editable && <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setDraft({ is_available: true, track_stock: false })}>Tambah varian</Button>}</div>
      {q.isLoading ? <SkeletonRows rows={2} /> : q.isError ? <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} /> :
        <ul className="divide-y divide-silver rounded-ctl border border-silver">{(q.data ?? []).map((v) => (
          <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm">
            <span><span className="font-medium">{v.name}</span>{v.is_archived && <Badge>Diarsipkan</Badge>}<span className="block text-steel tabular-nums">{v.price != null ? rupiah(v.price) : `Harga normal (${rupiah(product.base_price)})`}{v.track_stock && ` | stok ${number(v.stock_qty)}`}</span></span>
            {editable && <span className="flex gap-1"><Button size="sm" variant="secondary" onClick={() => setDraft(v)}>Ubah</Button><Button size="sm" variant="ghost" loading={archive.isPending} onClick={() => archive.mutate(v)}>{v.is_archived ? 'Aktifkan' : 'Arsipkan'}</Button></span>}
          </li>))}</ul>}
      <Overlay open={draft !== null} onClose={() => setDraft(null)} title={draft?.id ? 'Ubah varian' : 'Tambah varian'}>
        {draft && <RecordForm fields={fields} initial={draft} busy={save.isPending} onCancel={() => setDraft(null)} onSubmit={(v) => save.mutate({ ...v, id: draft.id })} />}
      </Overlay>
    </div>
  )
}

function Photos({ product, editable }: { product: Row; editable: boolean }) {
  const q = useTable('product_images', { eq: ['product_id', product.id], order: 'sort_order' })
  const inv = [['table', 'product_images'], ['crud', 'products']]
  const add = useAction(async (path: string | null) => {
    if (!path) return
    const first = !(q.data?.length)
    await run(supabase.from('product_images').insert({ product_id: product.id, path, alt: product.name, sort_order: q.data?.length ?? 0, is_primary: first }))
  }, { success: 'Foto ditambahkan', invalidate: inv })
  const primary = useAction(async (id: string) => {
    await run(supabase.from('product_images').update({ is_primary: false }).eq('product_id', product.id))
    await run(supabase.from('product_images').update({ is_primary: true, sort_order: -1 }).eq('id', id))
  }, { success: 'Foto utama diganti', invalidate: inv })
  const del = useAction(async (r: Row) => {
    await run(supabase.from('product_images').delete().eq('id', r.id))
    if (r.is_primary) { const next = (q.data ?? []).find((x) => x.id !== r.id); if (next) await run(supabase.from('product_images').update({ is_primary: true }).eq('id', next.id)) }
  }, { success: 'Foto dihapus', invalidate: inv })
  return (
    <div className="space-y-3">
      <p className="text-sm text-steel">Foto dipotong persegi dan dikecilkan otomatis sebelum diunggah. Foto utama tampil di katalog.</p>
      {q.isLoading ? <SkeletonRows rows={2} /> : <ul className="grid grid-cols-3 gap-3">{(q.data ?? []).map((i) => (
        <li key={i.id} className="space-y-1">
          <img src={publicUrl(i.path) ?? ''} alt={i.alt ?? ''} width={160} height={160} loading="lazy" className="aspect-square w-full rounded-ctl border border-silver object-cover" />
          {i.is_primary ? <Badge tone="ok">Foto utama</Badge> : null}
          {editable && <div className="flex gap-1">{!i.is_primary && <IconButton label="Jadikan foto utama" onClick={() => primary.mutate(i.id)}><Star className="h-4 w-4" /></IconButton>}<IconButton label="Hapus foto" onClick={() => del.mutate(i)}><Trash2 className="h-4 w-4" /></IconButton></div>}
        </li>))}</ul>}
      {!q.isLoading && !q.data?.length && <EmptyState title="Belum ada foto" message="Produk tanpa foto tampil dengan maskot CIMAU di katalog." />}
      {editable && <ImageField label="Tambah foto" value={null} onChange={(p) => add.mutate(p)} folder="produk" opt={{ aspect: 1, crop: true, maxSide: 1200 }} />}
    </div>
  )
}

function Tiers({ product, editable }: { product: Row; editable: boolean }) {
  const q = useTable('price_tiers', { select: '*,product_variants(name)', eq: ['product_id', product.id], order: 'min_qty' })
  const variants = useTable('product_variants', { eq: ['product_id', product.id], order: 'sort_order' })
  const [min, setMin] = useState<number | null>(null); const [price, setPrice] = useState<number | null>(null); const [vid, setVid] = useState(''); const [grp, setGrp] = useState('')
  const inv = [['table', 'price_tiers']]
  const add = useAction(async () => {
    if (!min || min < 1) throw new Error('Isi jumlah minimal (1 atau lebih).'); if (price == null) throw new Error('Isi harga per satuan.')
    await run(supabase.from('price_tiers').insert({ product_id: product.id, variant_id: vid || null, customer_group: grp || null, min_qty: min, unit_price: price }))
  }, { success: 'Harga bertingkat disimpan', invalidate: inv, onDone: () => { setMin(null); setPrice(null) } })
  const toggle = useAction(async (r: Row) => { await run(supabase.from('price_tiers').update({ is_active: !r.is_active }).eq('id', r.id)) }, { invalidate: inv })
  const del = useAction(async (r: Row) => { await run(supabase.from('price_tiers').delete().eq('id', r.id)) }, { success: 'Harga bertingkat dihapus', invalidate: inv })
  return (
    <div className="space-y-3">
      <p className="text-sm text-steel">Harga per satuan turun saat jumlah pesanan mencapai batas minimal. Tanpa kelompok pelanggan, harga berlaku untuk semua pembeli dan tampil di halaman produk. Sistem memilih harga paling murah yang memenuhi syarat.</p>
      {(q.data ?? []).length > 0 && <ul className="divide-y divide-silver rounded-ctl border border-silver text-sm">{q.data!.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"><span>Mulai {t.min_qty} : <strong className="tabular-nums">{rupiah(t.unit_price)}</strong><span className="block text-xs text-steel">{t.product_variants?.name ?? 'Semua varian'}, {t.customer_group ? CUSTOMER_GROUP[t.customer_group] : 'semua pelanggan'}{!t.is_active && ' (nonaktif)'}</span></span>
          {editable && <span className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => toggle.mutate(t)}>{t.is_active ? 'Nonaktifkan' : 'Aktifkan'}</Button><IconButton label="Hapus harga bertingkat" onClick={() => del.mutate(t)}><Trash2 className="h-4 w-4" /></IconButton></span>}</li>))}</ul>}
      {editable && <div className="grid gap-3 rounded-ctl bg-paper p-3 sm:grid-cols-2">
        <Field label="Jumlah minimal" htmlFor="t-min"><NumberInput id="t-min" value={min} onChange={setMin} /></Field>
        <Field label="Harga per satuan" htmlFor="t-pr"><NumberInput id="t-pr" value={price} onChange={setPrice} /></Field>
        <Field label="Varian" htmlFor="t-v"><Select id="t-v" value={vid} onChange={(e) => setVid(e.target.value)}><option value="">Semua varian</option>{variants.data?.filter((v) => !v.is_archived).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
        <Field label="Berlaku untuk" htmlFor="t-g"><Select id="t-g" value={grp} onChange={(e) => setGrp(e.target.value)}><option value="">Semua pelanggan</option>{Object.entries(CUSTOMER_GROUP).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <div className="sm:col-span-2"><Button loading={add.isPending} onClick={() => add.mutate()}>Simpan harga bertingkat</Button></div></div>}
    </div>
  )
}

function Recipe({ product }: { product: Row }) {
  const { can } = useAuth()
  const editable = can('stok', 'edit')
  const recipes = useTable('recipes', { select: '*,recipe_items(id,qty,ingredient_id)', eq: ['product_id', product.id] })
  const ings = useTable('ingredients', { select: 'id,name,unit,unit_cost', order: 'name' })
  const variants = useTable('product_variants', { eq: ['product_id', product.id] })
  const [draft, setDraft] = useState<Row | null>(null)
  const inv = [['table', 'recipes']]
  const unitCost = (r: Row) => {
    const mat = (r.recipe_items ?? []).reduce((s: number, it: Row) => s + Number(it.qty) * Number(ings.data?.find((i) => i.id === it.ingredient_id)?.unit_cost ?? 0), 0)
    return (mat + Number(r.labor_cost) + Number(r.overhead_cost) + Number(r.other_cost)) / Math.max(Number(r.yield_qty), 0.0001)
  }
  const save = useAction(async (d: Row) => {
    if (!(d.items as Row[]).length) throw new Error('Tambahkan minimal satu bahan.')
    if (!(Number(d.yield_qty) > 0)) throw new Error('Hasil per resep harus lebih dari 0.')
    const body = { product_id: product.id, variant_id: d.variant_id || null, name: d.name || null, yield_qty: d.yield_qty, labor_cost: d.labor_cost ?? 0, overhead_cost: d.overhead_cost ?? 0, other_cost: d.other_cost ?? 0, notes: d.notes || null }
    let id = d.id as string | undefined
    if (id) await run(supabase.from('recipes').update(body).eq('id', id))
    else { const r = await run(supabase.from('recipes').insert(body).select('id').single()); id = (r as unknown as Row).id }
    await run(supabase.from('recipe_items').delete().eq('recipe_id', id!))
    await run(supabase.from('recipe_items').insert((d.items as Row[]).map((i) => ({ recipe_id: id, ingredient_id: i.ingredient_id, qty: i.qty }))))
  }, { success: 'Resep disimpan', invalidate: inv, onDone: () => setDraft(null) })
  const del = useAction(async (r: Row) => { await run(supabase.from('recipes').delete().eq('id', r.id)) }, { success: 'Resep dihapus', invalidate: inv })
  return (
    <div className="space-y-3">
      <p className="text-sm text-steel">HPP per satuan dihitung dari harga bahan terbaru ditambah biaya tenaga kerja, overhead, dan biaya lain, dibagi hasil per resep. Nilai HPP pesanan dibekukan saat pesanan dibuat, jadi perubahan resep tidak mengubah laporan lama.</p>
      {recipes.data?.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-ctl border border-silver p-3 text-sm">
          <span><span className="font-medium">{r.name || 'Resep'}</span> ({variants.data?.find((v) => v.id === r.variant_id)?.name ?? 'semua varian'})<span className="block text-steel">Hasil {number(r.yield_qty)} satuan | HPP per satuan <strong className="tabular-nums text-midnight">{rupiah(Math.round(unitCost(r)))}</strong></span></span>
          {editable && <span className="flex gap-1"><Button size="sm" variant="secondary" onClick={() => setDraft({ ...r, items: (r.recipe_items ?? []).map((i: Row) => ({ ingredient_id: i.ingredient_id, qty: i.qty })) })}>Ubah</Button><IconButton label="Hapus resep" onClick={() => del.mutate(r)}><Trash2 className="h-4 w-4" /></IconButton></span>}
        </div>))}
      {!recipes.isLoading && !recipes.data?.length && <EmptyState title="Belum ada resep" message="Tanpa resep, HPP produk dihitung Rp 0 dan laba kotor tidak akurat." />}
      {editable && <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setDraft({ yield_qty: 1, labor_cost: 0, overhead_cost: 0, other_cost: 0, items: [] })}>Tambah resep</Button>}
      <Overlay open={draft !== null} onClose={() => setDraft(null)} title={draft?.id ? 'Ubah resep' : 'Tambah resep'} wide>
        {draft && <RecipeForm draft={draft} ings={ings.data ?? []} variants={variants.data ?? []} busy={save.isPending} onCancel={() => setDraft(null)} onSave={(d) => save.mutate(d)} />}
      </Overlay>
    </div>
  )
}

function RecipeForm({ draft, ings, variants, busy, onSave, onCancel }: { draft: Row; ings: Row[]; variants: Row[]; busy: boolean; onSave: (d: Row) => void; onCancel: () => void }) {
  const [d, setD] = useState<Row>(draft)
  const set = (k: string, v: unknown) => setD((c) => ({ ...c, [k]: v }))
  const items: Row[] = d.items
  const mat = items.reduce((s, it) => s + Number(it.qty ?? 0) * Number(ings.find((i) => i.id === it.ingredient_id)?.unit_cost ?? 0), 0)
  const hpp = (mat + Number(d.labor_cost ?? 0) + Number(d.overhead_cost ?? 0) + Number(d.other_cost ?? 0)) / Math.max(Number(d.yield_qty) || 1, 0.0001)
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onSave(d) }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama resep" htmlFor="r-n"><Input id="r-n" value={d.name ?? ''} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Untuk varian" htmlFor="r-v"><Select id="r-v" value={d.variant_id ?? ''} onChange={(e) => set('variant_id', e.target.value || null)}><option value="">Semua varian</option>{variants.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
        <Field label="Hasil per resep (satuan jual)" htmlFor="r-y"><NumberInput id="r-y" allowDecimal value={d.yield_qty} onChange={(v) => set('yield_qty', v)} /></Field>
        <Field label="Biaya tenaga kerja" htmlFor="r-l"><NumberInput id="r-l" value={d.labor_cost} onChange={(v) => set('labor_cost', v ?? 0)} /></Field>
        <Field label="Overhead" htmlFor="r-o"><NumberInput id="r-o" value={d.overhead_cost} onChange={(v) => set('overhead_cost', v ?? 0)} /></Field>
        <Field label="Biaya lain" htmlFor="r-x"><NumberInput id="r-x" value={d.other_cost} onChange={(v) => set('other_cost', v ?? 0)} /></Field>
      </div>
      <div><p className="label">Bahan dan kemasan</p>
        <ul className="space-y-2">{items.map((it, i) => (
          <li key={i} className="grid grid-cols-[1fr_110px_auto] gap-2">
            <Select aria-label={`Bahan ${i + 1}`} value={it.ingredient_id ?? ''} onChange={(e) => set('items', items.map((x, k) => k === i ? { ...x, ingredient_id: e.target.value } : x))}><option value="">Pilih bahan</option>{ings.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.unit})</option>)}</Select>
            <NumberInput aria-label={`Jumlah bahan ${i + 1}`} allowDecimal value={it.qty ?? null} onChange={(v) => set('items', items.map((x, k) => k === i ? { ...x, qty: v } : x))} />
            <IconButton label="Hapus bahan" onClick={() => set('items', items.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></IconButton>
          </li>))}</ul>
        <Button variant="secondary" size="sm" className="mt-2" onClick={() => set('items', [...items, { ingredient_id: '', qty: null }])}>Tambah bahan</Button>
      </div>
      <p className="rounded-ctl bg-paper p-3 text-sm">HPP per satuan: <strong className="tabular-nums">{rupiah(Math.round(hpp))}</strong></p>
      <div className="flex justify-end gap-2 border-t border-silver pt-4"><Button variant="secondary" onClick={onCancel}>Batal</Button>
        <Button type="submit" loading={busy} disabled={items.some((i) => !i.ingredient_id || !(Number(i.qty) > 0))}>Simpan resep</Button></div>
    </form>
  )
}

function Editor({ row, categories, onClose }: { row: Row | null; categories: Row[]; onClose: () => void }) {
  const { can } = useAuth()
  const editable = can('produk', 'edit')
  const qc = useQueryClient()
  const toast = useToast()
  const [tab, setTab] = useState<'info' | 'varian' | 'foto' | 'harga' | 'resep'>('info')
  const [rec, setRec] = useState<Row | null>(row)
  const fields = INFO.map((f) => f.key === 'category_id' ? { ...f, options: categories.map((c) => ({ value: c.id, label: c.name })) } : f)
  const save = useAction(async (v: Row) => {
    const body: Row = {}; for (const f of INFO) body[f.key] = v[f.key] === '' ? null : v[f.key]
    if (rec) { await run(supabase.from('products').update(body).eq('id', rec.id)); return { ...rec, ...body } }
    const created = (await run(supabase.from('products').insert(body).select('*').single())) as Row
    await run(supabase.from('product_variants').insert({ product_id: created.id, name: 'Standar', sort_order: 0 }))
    return created
  }, { success: (r) => `Produk ${(r as Row).name} disimpan`, invalidate: [['crud', 'products'], ['table', 'products']], onDone: (r) => { const created = !rec; setRec(r as Row); if (created) { setTab('varian'); toast.push('info', 'Varian "Standar" dibuat otomatis. Ubah atau tambah varian di tab Varian.') } } })
  const archive = useAction(async () => { await run(supabase.from('products').update({ is_archived: !rec!.is_archived, is_published: false }).eq('id', rec!.id)) }, { success: 'Status arsip diperbarui', invalidate: [['crud', 'products']], onDone: onClose })
  const dup = useAction(async () => {
    const p = rec!
    const slug = `${p.slug}-salinan-${Math.random().toString(36).slice(2, 6)}`
    const { id: _i, created_at: _c, updated_at: _u, ...rest } = p
    const np = (await run(supabase.from('products').insert({ ...rest, name: `${p.name} (salinan)`, slug, sku: null, is_published: false }).select('*').single())) as Row
    const vs = (await run(supabase.from('product_variants').select('*').eq('product_id', p.id).eq('is_archived', false))) as Row[]
    if (vs.length) await run(supabase.from('product_variants').insert(vs.map(({ id: _a, created_at: _b, stock_qty: _s, sku: _k, ...v }) => ({ ...v, product_id: np.id }))))
    else await run(supabase.from('product_variants').insert({ product_id: np.id, name: 'Standar' }))
    const ts = (await run(supabase.from('price_tiers').select('*').eq('product_id', p.id).is('variant_id', null))) as Row[]
    if (ts.length) await run(supabase.from('price_tiers').insert(ts.map(({ id: _a, created_at: _b, ...t }) => ({ ...t, product_id: np.id }))))
    return np
  }, { success: 'Produk diduplikasi sebagai draf (belum tampil di website)', invalidate: [['crud', 'products']], onDone: (r) => setRec(r as Row) })

  useEffect(() => { qc.invalidateQueries({ queryKey: ['table', 'product_variants'] }) }, [rec?.id, qc])
  const tabs = [{ id: 'info' as const, label: 'Info' }, ...(rec ? [{ id: 'varian' as const, label: 'Varian' }, { id: 'foto' as const, label: 'Foto' }, { id: 'harga' as const, label: 'Harga bertingkat' }, ...(can('stok') ? [{ id: 'resep' as const, label: 'Resep dan HPP' }] : [])] : [])]
  return (
    <div>
      <Tabs label="Bagian produk" tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'info' && <>
        <RecordForm key={rec?.id ?? 'new'} fields={fields} initial={rec ?? { is_available: true, is_published: false, unit: 'toples', base_price: 0, sort_order: 0 }} busy={save.isPending} readOnly={!editable} onCancel={onClose} onSubmit={(v) => save.mutate(v)} />
        {rec && editable && <div className="mt-4 flex flex-wrap gap-2 border-t border-silver pt-4"><Button variant="secondary" icon={<Copy className="h-4 w-4" />} loading={dup.isPending} onClick={() => dup.mutate()}>Duplikat produk</Button><Button variant="ghost" loading={archive.isPending} onClick={() => archive.mutate()}>{rec.is_archived ? 'Keluarkan dari arsip' : 'Arsipkan produk'}</Button></div>}
      </>}
      {rec && tab === 'varian' && <Variants product={rec} editable={editable} />}
      {rec && tab === 'foto' && <Photos product={rec} editable={editable} />}
      {rec && tab === 'harga' && <Tiers product={rec} editable={editable} />}
      {rec && tab === 'resep' && <Recipe product={rec} />}
    </div>
  )
}

function Promos() {
  const products = useTable('products', { select: 'id,name', order: 'name' })
  return <CrudPage module="produk" table="promotions" title="Promo" singular="Promo" description="Potongan harga untuk produk tertentu atau seluruh pesanan. Mode penumpukan promo diatur di Pengaturan, Aturan harga."
    orderBy={[{ column: 'created_at', ascending: false }]} searchColumns={['name']} deletable defaults={{ kind: 'percent', applies_to: 'line', min_qty: 1, min_subtotal: 0, is_active: true, product_ids: [], bundle_required: false, value: 0 }}
    columns={[
      { key: 'name', label: 'Promo', primary: true, render: (r) => r.name },
      { key: 'v', label: 'Potongan', render: (r) => r.kind === 'percent' ? `${r.value}%` : r.kind === 'nominal' ? `${rupiah(r.value)} per satuan` : `Harga ${rupiah(r.value)}` },
      { key: 'a', label: 'Berlaku', render: (r) => r.applies_to === 'order' ? `Seluruh pesanan (min ${rupiah(r.min_subtotal)})` : `Produk, min ${r.min_qty}` },
      { key: 'p', label: 'Periode', render: (r) => r.ends_at ? `s.d. ${new Date(r.ends_at).toLocaleDateString('id-ID')}` : 'Tanpa batas' },
      { key: 's', label: 'Status', render: (r) => <Badge tone={r.is_active ? 'ok' : 'neutral'}>{r.is_active ? 'Aktif' : 'Nonaktif'}</Badge> },
    ]}
    fields={[
      { key: 'name', label: 'Nama promo', type: 'text', required: true },
      { key: 'kind', label: 'Jenis potongan', type: 'select', required: true, half: true, options: [{ value: 'percent', label: 'Persen' }, { value: 'nominal', label: 'Nominal per satuan' }, { value: 'fixed_price', label: 'Harga tetap per satuan' }] },
      { key: 'value', label: 'Nilai', type: 'number', required: true, min: 0, half: true },
      { key: 'applies_to', label: 'Berlaku untuk', type: 'select', required: true, half: true, options: [{ value: 'line', label: 'Produk tertentu' }, { value: 'order', label: 'Seluruh pesanan' }] },
      { key: 'min_qty', label: 'Jumlah minimal', type: 'number', min: 1, half: true },
      { key: 'min_subtotal', label: 'Subtotal minimal (untuk promo pesanan)', type: 'money', half: true },
      { key: 'usage_limit', label: 'Batas pemakaian (opsional)', type: 'number', min: 1, half: true },
      { key: 'product_ids', label: 'Produk yang ikut promo', type: 'multi', hint: 'Kosongkan agar berlaku untuk semua produk.', options: (products.data ?? []).map((p) => ({ value: p.id, label: p.name })) },
      { key: 'bundle_required', label: 'Paket: semua produk yang dipilih harus ada di pesanan', type: 'bool' },
      { key: 'starts_at', label: 'Mulai', type: 'datetime', half: true },
      { key: 'ends_at', label: 'Berakhir', type: 'datetime', half: true },
      { key: 'note', label: 'Catatan', type: 'textarea' },
      { key: 'is_active', label: 'Promo aktif', type: 'bool' },
    ]} />
}

export default function Products() {
  const { can } = useAuth()
  const [view, setView] = useState<'produk' | 'promo'>('produk')
  const [page, setPage] = useState(0)
  const [search, setSearch] = useState('')
  const [deb, setDeb] = useState('')
  const [status, setStatus] = useState('aktif')
  const [open, setOpen] = useState<Row | 'new' | null>(null)
  const categories = useTable('categories', { order: 'name' })
  useEffect(() => { const t = setTimeout(() => { setDeb(search); setPage(0) }, 300); return () => clearTimeout(t) }, [search])
  const size = 20
  const list = useQuery({
    queryKey: ['crud', 'products', page, deb, status], placeholderData: (p) => p,
    queryFn: async () => {
      let q = supabase.from('products').select('*,product_variants(id,is_archived),product_images(path,is_primary)', { count: 'exact' })
      if (deb) q = q.or(`name.ilike.%${likeEscape(deb)}%,sku.ilike.%${likeEscape(deb)}%`)
      if (status === 'aktif') q = q.eq('is_archived', false); else if (status === 'tampil') q = q.eq('is_published', true).eq('is_archived', false); else if (status === 'draf') q = q.eq('is_published', false).eq('is_archived', false); else if (status === 'arsip') q = q.eq('is_archived', true)
      const { data, error, count } = await q.order('sort_order').order('name').range(page * size, page * size + size - 1)
      if (error) throw error
      return { rows: (data ?? []) as Row[], total: count ?? 0 }
    },
  })
  const catName = useMemo(() => new Map((categories.data ?? []).map((c) => [c.id, c.name])), [categories.data])
  const editable = can('produk', 'edit')
  if (view === 'promo') return <div><Tabs label="Produk dan promo" value={view} onChange={setView} tabs={[{ id: 'produk', label: 'Produk' }, { id: 'promo', label: 'Promo' }]} /><Promos /></div>
  return (
    <div>
      <Tabs label="Produk dan promo" value={view} onChange={setView} tabs={[{ id: 'produk', label: 'Produk' }, { id: 'promo', label: 'Promo' }]} />
      <PageHeader title="Produk" description="Kelola katalog, varian, foto, harga bertingkat, dan resep." actions={editable ? <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen('new')}>Tambah produk</Button> : undefined} />
      <div className="card overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-silver p-3 sm:flex-row">
          <Input type="search" aria-label="Cari produk" placeholder="Cari nama atau SKU" value={search} onChange={(e) => setSearch(e.target.value)} />
          <Select aria-label="Status produk" className="sm:w-48" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0) }}><option value="aktif">Semua (tanpa arsip)</option><option value="tampil">Tampil di website</option><option value="draf">Draf</option><option value="arsip">Diarsipkan</option></Select>
        </div>
        {list.isLoading ? <SkeletonRows /> : list.isError ? <ErrorState message={(list.error as Error).message} onRetry={() => list.refetch()} />
          : !list.data?.rows.length ? <EmptyState title={deb ? 'Produk tidak ditemukan' : 'Belum ada produk'} message={deb ? 'Coba kata kunci lain.' : 'Tambahkan produk pertama. Varian "Standar" dibuat otomatis.'} action={editable && !deb ? <Button onClick={() => setOpen('new')}>Tambah produk</Button> : undefined} />
          : <DataTable rows={list.data.rows} onRowClick={(r) => setOpen(r)} columns={[
            { key: 'n', label: 'Produk', primary: true, render: (r) => <span className="flex items-center gap-2">{r.product_images?.length ? <img src={publicUrl((r.product_images.find((i: Row) => i.is_primary) ?? r.product_images[0]).path) ?? ''} alt="" width={36} height={36} className="h-9 w-9 rounded object-cover" /> : <span className="h-9 w-9 rounded bg-paper" aria-hidden />}{r.name}</span> },
            { key: 'c', label: 'Kategori', render: (r) => catName.get(r.category_id) ?? '-' },
            { key: 'p', label: 'Harga normal', align: 'right', render: (r) => rupiah(r.base_price) },
            { key: 'v', label: 'Varian', render: (r) => (r.product_variants ?? []).filter((v: Row) => !v.is_archived).length },
            { key: 's', label: 'Status', render: (r) => r.is_archived ? <Badge>Arsip</Badge> : r.is_published ? <Badge tone={r.is_available ? 'ok' : 'warn'}>{r.is_available ? 'Tampil' : 'Tampil, habis'}</Badge> : <Badge tone="neutral">Draf</Badge> },
          ]} />}
        <Pagination page={page} pageSize={size} total={list.data?.total ?? 0} onPage={setPage} />
      </div>
      <Overlay open={open !== null} onClose={() => setOpen(null)} variant="drawer" wide title={open === 'new' ? 'Tambah produk' : open ? `Produk: ${open.name}` : ''}>
        {open !== null && <Editor key={open === 'new' ? 'new' : open.id} row={open === 'new' ? null : open} categories={categories.data ?? []} onClose={() => setOpen(null)} />}
      </Overlay>
    </div>
  )
}
