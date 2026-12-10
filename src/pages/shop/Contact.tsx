import { useSite } from '@/lib/site'
import { waLink } from '@/lib/format'
import { EmptyState, Skeleton } from '@/components/ui'

export default function Contact() {
  const { data, isLoading } = useSite()
  const id = data?.settings.identity
  if (isLoading) return <Skeleton className="h-48 w-full" />
  const wa = waLink(id?.whatsapp, 'Halo, saya ingin bertanya tentang pesanan.')
  const rows: [string, React.ReactNode][] = []
  if (id?.contact_name) rows.push(['Admin', id.contact_name])
  if (id?.whatsapp) rows.push(['WhatsApp', wa ? <a className="underline underline-offset-2" href={wa} target="_blank" rel="noreferrer">{id.whatsapp}</a> : id.whatsapp])
  if (id?.email) rows.push(['Email', <a className="underline underline-offset-2" href={`mailto:${id.email}`}>{id.email}</a>])
  if (id?.address) rows.push(['Alamat', id.address])
  if (id?.hours) rows.push(['Jam layanan', id.hours])
  for (const k of ['instagram', 'tiktok', 'facebook'] as const) if (id?.[k]) rows.push([k[0].toUpperCase() + k.slice(1), id[k]])
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-2 text-2xl">Kontak</h1>
      {id?.description && <p className="mb-4 text-slate2">{id.description}</p>}
      {rows.length === 0 ? <EmptyState title="Kontak belum diisi" message="Pemilik bisnis belum menambahkan informasi kontak." /> :
        <dl className="divide-y divide-silver rounded-card border border-silver bg-white">{rows.map(([k, v]) => <div key={k} className="grid grid-cols-[110px_1fr] gap-3 px-4 py-3 text-sm"><dt className="text-steel">{k}</dt><dd>{v}</dd></div>)}</dl>}
    </div>
  )
}
