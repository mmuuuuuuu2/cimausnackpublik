import { useEffect, useState, type ReactNode } from 'react'
import { Button, ErrorState, Skeleton, useToast } from '@/components/ui'
import { useSaveSetting, useSetting } from '@/lib/settings'
import { FieldInput, validateFields, type FieldDef } from '@/components/crud'

/** Formulir untuk satu kunci settings, dibangun dari definisi kolom yang sama dengan CrudPage. */
export function SettingForm({ settingKey, fields, defaults, readOnly, intro, transformIn, transformOut }: {
  settingKey: string; fields: FieldDef[]; defaults: Record<string, any>; readOnly?: boolean; intro?: ReactNode
  transformIn?: (v: Record<string, any>) => Record<string, any>; transformOut?: (v: Record<string, any>) => Record<string, any>
}) {
  const q = useSetting(settingKey, defaults)
  const save = useSaveSetting(settingKey)
  const toast = useToast()
  const [v, setV] = useState<Record<string, any> | null>(null)
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (q.data) setV(transformIn ? transformIn(q.data) : q.data) }, [q.data]) // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isError) return <ErrorState message={(q.error as Error).message} onRetry={() => q.refetch()} />
  if (!v) return <Skeleton className="h-48 w-full" />
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const bad = validateFields(fields, v!); setErrs(bad)
    if (Object.keys(bad).length) { toast.push('bad', 'Periksa isian yang bertanda merah.'); return }
    setBusy(true)
    try { await save(transformOut ? transformOut(v!) : v!); toast.push('ok', 'Pengaturan disimpan.') }
    catch (err) { toast.push('bad', (err as Error).message) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="card max-w-3xl space-y-4 p-4 sm:p-5" noValidate>
      {intro}
      <div className="grid gap-4 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.key} className={f.half ? '' : 'sm:col-span-2'}>
            <FieldInput f={f} value={v[f.key]} values={v} error={errs[f.key]} disabled={readOnly} onChange={(x) => setV({ ...v, [f.key]: x })} />
          </div>
        ))}
      </div>
      {!readOnly && <div className="flex justify-end"><Button type="submit" loading={busy}>Simpan pengaturan</Button></div>}
    </form>
  )
}
