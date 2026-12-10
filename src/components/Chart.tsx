import { rupiah } from '@/lib/format'

/** Grafik batang SVG sederhana. Setiap batang punya label teks untuk pembaca layar. */
export function BarChart({ data, label }: { data: { label: string; value: number }[]; label: string }) {
  const max = Math.max(...data.map((d) => d.value), 1)
  const W = 640, H = 180, pad = 24, bw = Math.max(4, Math.min(36, (W - pad * 2) / Math.max(data.length, 1) - 6))
  const step = (W - pad * 2) / Math.max(data.length, 1)
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 22}`} role="img" aria-label={label} className="w-full">
        <line x1={pad} x2={W - pad} y1={H} y2={H} stroke="#CCD0CF" />
        {data.map((d, i) => {
          const h = Math.round((d.value / max) * (H - 16)); const x = pad + i * step + (step - bw) / 2
          return <g key={d.label}><rect x={x} y={H - h} width={bw} height={Math.max(h, d.value > 0 ? 2 : 0)} rx={3} fill="#E8912D"><title>{`${d.label}: ${rupiah(d.value)}`}</title></rect>
            {(data.length <= 10 || i % Math.ceil(data.length / 8) === 0) && <text x={x + bw / 2} y={H + 16} textAnchor="middle" fontSize="11" fill="#4A5C6A">{d.label}</text>}</g>
        })}
      </svg>
      <figcaption className="sr-only">{data.map((d) => `${d.label}: ${rupiah(d.value)}`).join('; ')}</figcaption>
    </figure>
  )
}
