import { useMemo, useState } from 'react'
import { Field, Input, Select } from '@/components/ui'
import { dayEndIso, dayStartIso, todayJakarta } from '@/lib/format'

export interface Period { key: string; from: string; to: string; label: string; fromYmd: string; toYmd: string }
const PRESETS = [
  ['today', 'Hari ini'], ['yesterday', 'Kemarin'], ['7d', '7 hari terakhir'], ['30d', '30 hari terakhir'], ['month', 'Bulan ini'], ['lastmonth', 'Bulan lalu'], ['year', 'Tahun ini'], ['custom', 'Pilih tanggal'],
] as const

function range(key: string, c1: string, c2: string): [string, string] {
  const t = todayJakarta(); const [y, m] = t.split('-').map(Number)
  const pad = (n: number) => String(n).padStart(2, '0')
  const lastDay = (yy: number, mm: number) => new Date(yy, mm, 0).getDate()
  switch (key) {
    case 'today': return [t, t]
    case 'yesterday': { const d = todayJakarta(-1); return [d, d] }
    case '7d': return [todayJakarta(-6), t]
    case '30d': return [todayJakarta(-29), t]
    case 'month': return [`${y}-${pad(m)}-01`, t]
    case 'lastmonth': { const py = m === 1 ? y - 1 : y; const pm = m === 1 ? 12 : m - 1; return [`${py}-${pad(pm)}-01`, `${py}-${pad(pm)}-${pad(lastDay(py, pm))}`] }
    case 'year': return [`${y}-01-01`, t]
    default: return [c1 || t, c2 || c1 || t]
  }
}

export function usePeriod(initial = '30d') {
  const [key, setKey] = useState(initial); const [c1, setC1] = useState(todayJakarta(-6)); const [c2, setC2] = useState(todayJakarta())
  const period = useMemo<Period>(() => {
    let [a, b] = range(key, c1, c2); if (b < a) [a, b] = [b, a]
    return { key, fromYmd: a, toYmd: b, from: dayStartIso(a), to: dayEndIso(b), label: PRESETS.find((p) => p[0] === key)?.[1] ?? '' }
  }, [key, c1, c2])
  const ui = (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Periode" htmlFor="per"><Select id="per" value={key} onChange={(e) => setKey(e.target.value)}>{PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
      {key === 'custom' && <>
        <Field label="Dari" htmlFor="per-a"><Input id="per-a" type="date" value={c1} max={c2} onChange={(e) => setC1(e.target.value)} /></Field>
        <Field label="Sampai" htmlFor="per-b"><Input id="per-b" type="date" value={c2} min={c1} onChange={(e) => setC2(e.target.value)} /></Field></>}
    </div>
  )
  return { period, ui }
}
