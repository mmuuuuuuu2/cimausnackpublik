import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { readSavedOrders } from '@/lib/cart'
import { dateTime } from '@/lib/format'
import { Button, Field, Input } from '@/components/ui'

export default function FindOrder() {
  const nav = useNavigate()
  const [v, setV] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const saved = readSavedOrders()
  function go(e: FormEvent) {
    e.preventDefault()
    const m = v.trim().match(/[a-f0-9]{32,}/i)
    if (!m) { setErr('Tempel tautan pelacakan atau kode pelacakan dari pesan konfirmasi.'); return }
    nav(`/pesanan/${m[0].toLowerCase()}`)
  }
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="text-2xl">Lacak pesanan</h1>
      <form onSubmit={go} className="space-y-3 rounded-card border border-silver bg-white p-4" noValidate>
        <Field label="Tautan atau kode pelacakan" htmlFor="tok" error={err} hint="Tautan ada di halaman setelah Anda membuat pesanan. Nomor pesanan saja tidak cukup demi keamanan data Anda."><Input id="tok" value={v} onChange={(e) => { setV(e.target.value); setErr(null) }} /></Field>
        <Button type="submit">Buka pesanan</Button>
      </form>
      <section aria-labelledby="tersimpan">
        <h2 id="tersimpan" className="mb-2 text-lg">Pesanan dari perangkat ini</h2>
        {saved.length === 0 ? <p className="text-sm text-steel">Belum ada pesanan tersimpan di perangkat ini. <Link className="underline underline-offset-2" to="/katalog">Mulai belanja</Link></p>
          : <ul className="divide-y divide-silver rounded-card border border-silver bg-white">{saved.map((s) => <li key={s.token}><Link to={`/pesanan/${s.token}`} className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-2 hover:bg-paper"><span className="font-medium tabular-nums">{s.order_no}</span><span className="text-sm text-steel">{dateTime(s.at)}</span></Link></li>)}</ul>}
      </section>
    </div>
  )
}
