import { CrudPage } from '@/components/crud'
import { Badge } from '@/components/ui'
import { waLink } from '@/lib/format'

export default function Suppliers() {
  return <CrudPage module="supplier" table="suppliers" title="Supplier" singular="Supplier" description="Pemasok bahan baku dan kemasan."
    orderBy={[{ column: 'name' }]} searchColumns={['name', 'contact_name', 'supplies']} deletable defaults={{ is_active: true }}
    columns={[
      { key: 'name', label: 'Supplier', primary: true, render: (r) => r.name },
      { key: 'supplies', label: 'Menyediakan', render: (r) => r.supplies || '-' },
      { key: 'contact', label: 'Kontak', render: (r) => { const w = waLink(r.whatsapp || r.phone); return w ? <a className="underline" href={w} target="_blank" rel="noreferrer">{r.whatsapp || r.phone}</a> : r.phone || '-' } },
      { key: 'st', label: 'Status', render: (r) => <Badge tone={r.is_active ? 'ok' : 'neutral'}>{r.is_active ? 'Aktif' : 'Nonaktif'}</Badge> },
    ]}
    fields={[
      { key: 'name', label: 'Nama supplier', type: 'text', required: true, half: true },
      { key: 'contact_name', label: 'Nama kontak', type: 'text', half: true },
      { key: 'phone', label: 'Telepon', type: 'tel', half: true },
      { key: 'whatsapp', label: 'WhatsApp', type: 'tel', half: true },
      { key: 'supplies', label: 'Bahan yang disediakan', type: 'text' },
      { key: 'address', label: 'Alamat', type: 'textarea' },
      { key: 'notes', label: 'Catatan', type: 'textarea' },
      { key: 'is_active', label: 'Supplier aktif', type: 'bool' },
    ]} />
}
