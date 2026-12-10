import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { CrudPage } from '@/components/crud'
import { Badge, Button, Field, IconButton, NumberInput, Select, Notice } from '@/components/ui'
import { CUSTOMER_GROUP, normPhone, rupiah, waLink } from '@/lib/format'
import { run, supabase, useAction, useTable } from '@/lib/hooks'
import type { Row } from '@/lib/api'

function SpecialPrices({ customer }: { customer: Row }) {
  const products = useTable('products', { select: 'id,name,base_price,product_variants(id,name)', order: 'name' })
  const list = useTable('customer_pricing', { select: 'id,unit_price,product_id,variant_id,products(name),product_variants(name)', eq: ['customer_id', customer.id] })
  const [pid, setPid] = useState(''); const [vid, setVid] = useState(''); const [price, setPrice] = useState<number | null>(null)
  const prod = products.data?.find((p) => p.id === pid)
  const add = useAction(async () => { if (!pid || price == null) throw new Error('Pilih produk dan isi harga khusus.'); await run(supabase.from('customer_pricing').insert({ customer_id: customer.id, product_id: pid, variant_id: vid || null, unit_price: price })) },
    { success: 'Harga khusus disimpan', invalidate: [['table', 'customer_pricing']], onDone: () => { setPid(''); setVid(''); setPrice(null) } })
  const del = useAction(async (id: string) => { await run(supabase.from('customer_pricing').delete().eq('id', id)) }, { success: 'Harga khusus dihapus', invalidate: [['table', 'customer_pricing']] })
  return (
    <section className="space-y-3 border-t border-silver pt-4" aria-labelledby="hk">
      <h3 id="hk" className="text-base">Harga khusus pelanggan ini</h3>
      <p className="text-sm text-steel">Menimpa harga normal dan harga bertingkat untuk produk yang dipilih.</p>
      {list.data?.length ? <ul className="divide-y divide-silver rounded-ctl border border-silver text-sm">{list.data.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 px-3 py-2"><span>{r.products?.name}{r.product_variants?.name ? ` (${r.product_variants.name})` : ''}<span className="ml-2 font-semibold tabular-nums">{rupiah(r.unit_price)}</span></span><IconButton label="Hapus harga khusus" onClick={() => del.mutate(r.id)}><Trash2 className="h-4 w-4" /></IconButton></li>)}</ul> : <p className="text-sm text-steel">Belum ada harga khusus.</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Produk" htmlFor="sp-p"><Select id="sp-p" value={pid} onChange={(e) => { setPid(e.target.value); setVid('') }}><option value="">Pilih produk</option>{products.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        <Field label="Varian" htmlFor="sp-v"><Select id="sp-v" value={vid} onChange={(e) => setVid(e.target.value)} disabled={!prod}><option value="">Semua varian</option>{prod?.product_variants?.map((v: Row) => <option key={v.id} value={v.id}>{v.name}</option>)}</Select></Field>
        <Field label="Harga khusus per satuan" htmlFor="sp-h"><NumberInput id="sp-h" value={price} onChange={setPrice} /></Field>
        <div className="flex items-end"><Button variant="secondary" loading={add.isPending} onClick={() => add.mutate()}>Simpan harga khusus</Button></div>
      </div>
    </section>
  )
}

export default function Customers() {
  return <CrudPage module="customer" table="customers" title="Customer" singular="Customer" description="Data pelanggan dan kelompok harganya. Pelanggan tercatat otomatis saat memesan; Anda bisa menambahkan atau mengubah kelompok harga di sini."
    orderBy={[{ column: 'created_at', ascending: false }]} searchColumns={['name', 'phone', 'email']} defaults={{ price_group: 'retail', is_active: true }} prepare={(v) => ({ ...v, phone: normPhone(String(v.phone ?? '')) })}
    columns={[
      { key: 'name', label: 'Nama', primary: true, render: (r) => r.name },
      { key: 'phone', label: 'WhatsApp', render: (r) => { const w = waLink(r.phone); return w ? <a className="underline" href={w} target="_blank" rel="noreferrer">{r.phone}</a> : r.phone } },
      { key: 'g', label: 'Kelompok harga', render: (r) => <Badge tone={r.price_group === 'retail' ? 'neutral' : 'info'}>{CUSTOMER_GROUP[r.price_group]}</Badge> },
      { key: 'st', label: 'Status', render: (r) => <Badge tone={r.is_active ? 'ok' : 'neutral'}>{r.is_active ? 'Aktif' : 'Nonaktif'}</Badge> },
    ]}
    fields={[
      { key: 'name', label: 'Nama', type: 'text', required: true, half: true },
      { key: 'phone', label: 'Nomor WhatsApp', type: 'tel', required: true, half: true, hint: 'Nomor ini menjadi identitas pelanggan.' },
      { key: 'email', label: 'Email', type: 'email', half: true },
      { key: 'price_group', label: 'Kelompok harga', type: 'select', required: true, half: true, options: Object.entries(CUSTOMER_GROUP).map(([value, label]) => ({ value, label })) },
      { key: 'address', label: 'Alamat', type: 'textarea' },
      { key: 'notes', label: 'Catatan internal', type: 'textarea' },
      { key: 'is_active', label: 'Pelanggan aktif', type: 'bool' },
    ]}
    renderExtra={(row) => row ? <SpecialPrices customer={row} /> : <Notice tone="info">Simpan pelanggan dulu untuk menambahkan harga khusus.</Notice>} />
}
