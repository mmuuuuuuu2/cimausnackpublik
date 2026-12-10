import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { publicUrl } from './supabase'
import { dateTime, rupiah } from './format'

export interface InvoiceData {
  invoice_no: string
  type: 'product' | 'shipping'
  issued_at: string
  snapshot: any
  live?: { paid_total: number; remaining: number; payment_status: string; shipping_paid: number; shipping_remaining: number; shipping_payment_status: string }
}

async function toDataUrl(url: string): Promise<{ data: string; w: number; h: number } | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    const data: string = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(blob) })
    const dim: { w: number; h: number } = await new Promise((ok) => { const i = new Image(); i.onload = () => ok({ w: i.width, h: i.height }); i.onerror = () => ok({ w: 1, h: 1 }); i.src = data })
    return { data, ...dim }
  } catch { return null }
}

/** Invoice minimalis. Seluruh isi diambil dari snapshot saat invoice terbit, kecuali sisa tagihan yang selalu terbaru. */
export async function buildInvoicePdf(inv: InvoiceData, opts: { save?: boolean } = { save: true }) {
  const s = inv.snapshot
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const M = 44
  let y = 48

  const logoPath = s.assets?.logo_invoice_path ?? s.assets?.logo_header_path
  const logo = await toDataUrl(publicUrl(logoPath) ?? '/brand/logo-300.png')
  if (logo) {
    const h = 44, w = (logo.w / logo.h) * h
    doc.addImage(logo.data, logo.data.includes('image/png') ? 'PNG' : 'WEBP', M, y - 8, w, h)
  }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10)
  doc.setTextColor(6, 20, 27)
  doc.text(s.invoice_settings?.issuer || s.business?.name || 'CIMAU SNACK', W - M, y, { align: 'right' })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(74, 92, 106)
  const addr = doc.splitTextToSize(s.invoice_settings?.address || s.business?.address || '', 220)
  if (addr[0]) doc.text(addr, W - M, y + 13, { align: 'right' })

  y = 118
  doc.setTextColor(6, 20, 27); doc.setFont('helvetica', 'bold'); doc.setFontSize(18)
  doc.text(inv.type === 'shipping' ? 'Invoice Pengiriman' : 'Invoice', M, y)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(74, 92, 106)
  doc.text(`No. ${inv.invoice_no}`, M, y + 16)
  doc.text(`Terbit ${dateTime(inv.issued_at)}`, M, y + 29)
  doc.text(`Pesanan ${s.order?.order_no ?? ''}`, M, y + 42)

  doc.setFont('helvetica', 'bold'); doc.setTextColor(6, 20, 27); doc.text('Ditagihkan kepada', W / 2 + 20, y)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(37, 55, 69)
  const cust = [s.order?.customer_name, s.order?.customer_phone, s.order?.shipping_address].filter(Boolean).join('\n')
  doc.text(doc.splitTextToSize(cust, W / 2 - M - 20), W / 2 + 20, y + 16)

  y += 74
  const money = (n: unknown) => rupiah(Number(n ?? 0))
  if (inv.type === 'product') {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M },
      head: [['Produk', 'Jumlah', 'Harga', 'Potongan', 'Subtotal']],
      body: (s.items ?? []).map((i: any) => [`${i.product_name}${i.variant_name ? ' (' + i.variant_name + ')' : ''}`, `${i.qty}`, money(i.unit_price), i.discount > 0 ? money(i.discount) : '-', money(i.subtotal)]),
      styles: { fontSize: 9, cellPadding: 6, textColor: [6, 20, 27] }, headStyles: { fillColor: [17, 33, 45], textColor: 255 },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' } },
    })
  } else {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M }, head: [['Keterangan', 'Jumlah']],
      body: [[`Ongkos kirim${s.shipping?.courier ? ' (' + s.shipping.courier + ')' : ''}${s.shipping?.tracking_no ? ', resi ' + s.shipping.tracking_no : ''}`, money(s.shipping?.cost)]],
      styles: { fontSize: 9, cellPadding: 6, textColor: [6, 20, 27] }, headStyles: { fillColor: [17, 33, 45], textColor: 255 }, columnStyles: { 1: { halign: 'right' } },
    })
  }
  y = (doc as any).lastAutoTable.finalY + 14

  const rows: [string, string, boolean?][] = []
  if (inv.type === 'product') {
    const t = s.totals ?? {}
    rows.push(['Subtotal', money(t.subtotal)])
    if (Number(t.order_discount) > 0) rows.push(['Potongan pesanan', '-' + money(t.order_discount)])
    if (Number(t.adjustment) !== 0) rows.push(['Penyesuaian', money(t.adjustment)])
    if (Number(t.payment_fee) > 0) rows.push(['Biaya tambahan pembayaran', money(t.payment_fee)])
    rows.push(['Total', money(t.total), true])
    if (s.order?.pay_mode === 'dp') rows.push(['DP yang harus dibayar', money(t.dp_amount)])
    if (inv.live) { rows.push(['Sudah dibayar', money(inv.live.paid_total)]); rows.push(['Sisa tagihan', money(inv.live.remaining), true]) }
  } else {
    const sh = s.shipping ?? {}
    rows.push(['Ongkos kirim', money(sh.cost)])
    if (Number(sh.fee) > 0) rows.push(['Biaya tambahan pembayaran', money(sh.fee)])
    rows.push(['Total pengiriman', money(sh.total), true])
    if (inv.live) { rows.push(['Sudah dibayar', money(inv.live.shipping_paid)]); rows.push(['Sisa tagihan', money(inv.live.shipping_remaining), true]) }
  }
  doc.setFontSize(9.5)
  for (const [k, v, bold] of rows) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setTextColor(6, 20, 27)
    doc.text(k, W - M - 170, y); doc.text(v, W - M, y, { align: 'right' }); y += 16
  }

  y += 14
  const pm = s.payment_method
  if (pm) {
    if (y > 700) { doc.addPage(); y = 56 }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Cara pembayaran', M, y); y += 14
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(37, 55, 69)
    const lines = [pm.name, pm.account_number ? `${pm.account_number}${pm.account_name ? ' a.n. ' + pm.account_name : ''}` : null, pm.instructions].filter(Boolean) as string[]
    for (const l of lines) { const w = doc.splitTextToSize(l, W - 2 * M); doc.text(w, M, y); y += w.length * 12 }
    if (pm.qris_path) {
      const q = await toDataUrl(publicUrl(pm.qris_path) ?? '')
      if (q) {
        const size = 130
        if (y + size > 780) { doc.addPage(); y = 56 }
        doc.addImage(q.data, q.data.includes('png') ? 'PNG' : q.data.includes('webp') ? 'WEBP' : 'JPEG', M, y + 4, size, size * (q.h / q.w))
        y += size * (q.h / q.w) + 12
      }
    }
    y += 6
  }

  const notes: string[] = Array.isArray(s.invoice_settings?.notes) ? s.invoice_settings.notes : []
  const catatan = inv.type === 'product' && !notes.some((n) => /ongkos kirim/i.test(n)) ? ['Harga belum termasuk ongkos kirim.', ...notes] : notes
  if (s.invoice_settings?.payment_terms) catatan.push(s.invoice_settings.payment_terms)
  if (catatan.length) {
    if (y > 740) { doc.addPage(); y = 56 }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(6, 20, 27); doc.text('Catatan Penting', M, y); y += 14
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(37, 55, 69)
    for (const n of catatan) { const w = doc.splitTextToSize('- ' + n, W - 2 * M); doc.text(w, M, y); y += w.length * 12 + 2 }
  }

  if (opts.save !== false) doc.save(`${inv.invoice_no}.pdf`)
  return doc
}
