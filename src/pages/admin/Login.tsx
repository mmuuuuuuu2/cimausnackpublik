import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { LoginError, useAuth } from '@/lib/auth'
import { FALLBACK } from '@/lib/site'
import { Button, Field, Input, Notice, Spinner } from '@/components/ui'

export default function Login() {
  const { profile, loading, login } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [email, setEmail] = useState('')
  const [pin, setPin] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [until, setUntil] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  const pinRef = useRef<HTMLInputElement>(null)
  useEffect(() => { document.title = 'Masuk admin | CIMAU SNACK' }, [])
  useEffect(() => { if (!until) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [until])

  if (loading) return <div className="grid min-h-dvh place-items-center"><Spinner label="Memeriksa sesi login" /></div>
  if (profile) return <Navigate to={(loc.state as { from?: string } | null)?.from ?? '/admin/dashboard'} replace />

  const left = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0
  const locked = left > 0
  const pinOk = /^\d{6}$/.test(pin)
  const emailOk = /^\S+@\S+\.\S+$/.test(email.trim())

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || locked || !pinOk || !emailOk) return
    setBusy(true); setError(null)
    try {
      await login(email.trim().toLowerCase(), pin)
      nav((loc.state as { from?: string } | null)?.from ?? '/admin/dashboard', { replace: true })
    } catch (err) {
      setPin('')
      if (err instanceof LoginError && err.retryAfter) setUntil(Date.now() + err.retryAfter * 1000)
      setError((err as Error).message)
      pinRef.current?.focus()
    } finally { setBusy(false) }
  }

  return (
    <main className="grid min-h-dvh md:grid-cols-[1fr_1.1fr]">
      <section className="hidden bg-navy p-10 md:flex md:flex-col md:justify-between">
        <img src={FALLBACK.logoLarge} alt="CIMAU SNACK" width={112} height={112} className="h-28 w-28 rounded-card bg-cream object-contain p-2" />
        <div>
          <p className="max-w-xs text-3xl font-semibold leading-tight text-white">Pesanan, stok, dan keuangan dalam satu tempat.</p>
          <p className="mt-3 max-w-xs text-cool">Khusus untuk tim CIMAU SNACK.</p>
        </div>
      </section>
      <section className="flex items-center justify-center bg-cream px-4 py-10">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4" noValidate>
          <img src={FALLBACK.logo} alt="CIMAU SNACK" width={64} height={64} className="h-16 w-16 object-contain md:hidden" />
          <div><h1 className="text-2xl">Masuk ke dashboard</h1><p className="mt-1 text-sm text-steel">Gunakan email dan PIN 6 angka yang diberikan pemilik.</p></div>
          {error && <Notice tone="bad">{error}{locked && <span className="mt-1 block font-semibold tabular-nums">Coba lagi dalam {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>}</Notice>}
          <Field label="Email" htmlFor="email"><Input id="email" type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} required /></Field>
          <Field label="PIN 6 angka" htmlFor="pin" hint={pin && !pinOk ? 'PIN terdiri dari 6 angka.' : undefined}>
            <div className="relative">
              <Input id="pin" ref={pinRef} type={show ? 'text' : 'password'} inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} className="pr-12 tracking-[0.4em]"
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} disabled={busy} required />
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Sembunyikan PIN' : 'Tampilkan PIN'} aria-pressed={show} className="absolute right-1 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-ctl text-steel hover:bg-silver/50">
                {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </Field>
          <Button type="submit" variant="primary" className="w-full" loading={busy} disabled={locked || !pinOk || !emailOk}>Masuk</Button>
          <p className="text-xs text-steel">Setelah 5 kali salah, login dikunci selama 15 menit.</p>
        </form>
      </section>
    </main>
  )
}
