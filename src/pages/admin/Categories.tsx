import { CrudPage } from '@/components/crud'
import { Badge } from '@/components/ui'
import { publicUrl } from '@/lib/supabase'

export default function Categories() {
  return <CrudPage module="kategori" table="categories" title="Kategori" singular="Kategori" description="Kelompokkan produk agar mudah dicari di katalog."
    orderBy={[{ column: 'sort_order' }, { column: 'name' }]} searchColumns={['name']} deletable defaults={{ is_active: true, sort_order: 0 }}
    columns={[
      { key: 'name', label: 'Nama', primary: true, render: (r) => <span className="flex items-center gap-2">{r.image_path && <img src={publicUrl(r.image_path) ?? ''} alt="" width={32} height={32} className="h-8 w-8 rounded object-cover" />}{r.name}</span> },
      { key: 'slug', label: 'Slug', render: (r) => r.slug },
      { key: 'sort', label: 'Urutan', render: (r) => r.sort_order },
      { key: 'st', label: 'Status', render: (r) => <Badge tone={r.is_active ? 'ok' : 'neutral'}>{r.is_active ? 'Tampil' : 'Disembunyikan'}</Badge> },
    ]}
    fields={[
      { key: 'name', label: 'Nama kategori', type: 'text', required: true, half: true },
      { key: 'slug', label: 'Slug', type: 'slug', required: true, slugFrom: 'name', half: true },
      { key: 'description', label: 'Deskripsi', type: 'textarea' },
      { key: 'image_path', label: 'Gambar kategori', type: 'image', folder: 'kategori', aspect: 1 },
      { key: 'sort_order', label: 'Urutan tampil', type: 'number', half: true, hint: 'Angka kecil tampil lebih dulu.' },
      { key: 'is_active', label: 'Tampilkan di website', type: 'bool' },
    ]} />
}
