import { useSite } from '@/lib/site'
import { EmptyState, Skeleton } from '@/components/ui'

export default function Policies() {
  const { data, isLoading } = useSite()
  const sections = data?.settings.policies?.sections ?? []
  if (isLoading) return <Skeleton className="h-64 w-full" />
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-5 text-2xl">Kebijakan</h1>
      {sections.length === 0 ? <EmptyState title="Kebijakan belum diisi" message="Pemilik bisnis belum menambahkan kebijakan." /> :
        <div className="space-y-6">{sections.map((s) => <section key={s.title}><h2 className="mb-1 text-lg">{s.title}</h2><p className="whitespace-pre-line text-slate2">{s.body}</p></section>)}</div>}
    </div>
  )
}
