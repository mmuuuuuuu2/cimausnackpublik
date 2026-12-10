import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/ui'

export default function NotFound({ admin }: { admin?: boolean }) {
  return <EmptyState title="Halaman tidak ditemukan" message="Alamat yang Anda buka tidak ada atau sudah dipindahkan."
    action={<Link className="inline-flex min-h-[44px] items-center rounded-ctl bg-navy px-4 font-medium text-white" to={admin ? '/admin/dashboard' : '/katalog'}>{admin ? 'Kembali ke dashboard' : 'Lihat katalog'}</Link>} />
}
