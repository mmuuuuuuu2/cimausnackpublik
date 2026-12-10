import { useRef, useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { publicUrl, type Bucket } from '@/lib/supabase'
import { uploadImage, validateFile, type PrepareOptions } from '@/lib/storage'
import { Button, Notice } from '@/components/ui'

/** Unggah gambar ke Storage. Gambar dipotong dan dikecilkan di browser sebelum diunggah. */
export function ImageField({ label, value, onChange, folder, bucket = 'public-assets', opt, disabled }: { label: string; value: string | null | undefined; onChange: (path: string | null) => void; folder: string; bucket?: Bucket; opt?: PrepareOptions; disabled?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const ref = useRef<HTMLInputElement>(null)
  const url = publicUrl(value, bucket)
  async function pick(file: File | undefined) {
    if (!file) return
    const bad = validateFile(file); if (bad) { setErr(bad); return }
    setBusy(true); setErr(null)
    try { const r = await uploadImage(bucket, folder, file, opt); onChange(r.path) }
    catch (e) { setErr((e as Error).message) } finally { setBusy(false); if (ref.current) ref.current.value = '' }
  }
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex items-center gap-3">
        <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-ctl border border-silver bg-paper">
          {url ? <img src={url} alt={`Pratinjau ${label}`} width={80} height={80} className="h-full w-full object-cover" /> : <ImagePlus className="h-6 w-6 text-cool" aria-hidden />}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" loading={busy} disabled={disabled} onClick={() => ref.current?.click()}>{url ? 'Ganti gambar' : 'Pilih gambar'}</Button>
          {url && <Button variant="ghost" size="sm" disabled={disabled || busy} icon={<Trash2 className="h-4 w-4" />} onClick={() => onChange(null)}>Hapus</Button>}
        </div>
        <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label={`Berkas ${label}`} onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      {err && <div className="mt-2"><Notice tone="bad">{err}</Notice></div>}
    </div>
  )
}
