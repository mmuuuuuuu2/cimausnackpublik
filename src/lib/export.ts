import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

export type Cell = string | number | null | undefined
export interface Sheet { title: string; headers: string[]; rows: Cell[][]; widths?: number[] }

function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

const esc = (c: Cell) => {
  const s = c == null ? '' : String(c)
  // Awalan = + - @ dinetralkan agar tidak dibaca sebagai rumus saat dibuka di Excel.
  const safe = /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function exportCsv(name: string, s: Sheet) {
  const body = [s.headers, ...s.rows].map((r) => r.map(esc).join(',')).join('\r\n')
  download(new Blob(['﻿' + body], { type: 'text/csv;charset=utf-8' }), `${name}.csv`)
}

export async function exportXlsx(name: string, s: Sheet) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const header = s.headers.map((h) => ({ value: h, fontWeight: 'bold' as const }))
  const data = [header, ...s.rows.map((r) => r.map((c) => (typeof c === 'number' ? { value: c, type: Number } : { value: c == null ? '' : String(c), type: String })))]
  await writeXlsxFile(data as never, { sheet: s.title.slice(0, 30), columns: (s.widths ?? s.headers.map(() => 20)).map((width) => ({ width })), fileName: `${name}.xlsx` } as never)
}

export function exportPdf(name: string, s: Sheet, subtitle?: string) {
  const doc = new jsPDF({ orientation: s.headers.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(s.title, 40, 44)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9)
  if (subtitle) doc.text(subtitle, 40, 60)
  autoTable(doc, {
    startY: subtitle ? 72 : 60, head: [s.headers], body: s.rows.map((r) => r.map((c) => (c == null ? '' : String(c)))),
    styles: { fontSize: 8, cellPadding: 4, textColor: [6, 20, 27] }, headStyles: { fillColor: [17, 33, 45], textColor: 255 },
    alternateRowStyles: { fillColor: [247, 244, 238] }, margin: { left: 40, right: 40 },
  })
  doc.save(`${name}.pdf`)
}
