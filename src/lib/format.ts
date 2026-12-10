const rp = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })
const num = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })

export const rupiah = (n: number | string | null | undefined) => rp.format(Number(n ?? 0)).replace(/ /g, ' ')
export const number = (n: number | string | null | undefined) => num.format(Number(n ?? 0))

const TZ = 'Asia/Jakarta'
export const dateTime = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: TZ }).format(new Date(d)) : '-'
export const dateOnly = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: TZ }).format(new Date(d)) : '-'

/** yyyy-mm-dd untuk hari ini di zona Jakarta. */
export function todayJakarta(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d)
}
/** Awal hari Jakarta (yyyy-mm-dd) menjadi ISO dengan offset +07:00. */
export const dayStartIso = (ymd: string) => new Date(`${ymd}T00:00:00+07:00`).toISOString()
export const dayEndIso = (ymd: string) => new Date(new Date(`${ymd}T00:00:00+07:00`).getTime() + 86400000).toISOString()

export function slugify(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
}

export function waLink(phone: string | null | undefined, text?: string): string | null {
  const d = (phone ?? '').replace(/\D/g, '')
  if (d.length < 8) return null
  const n = d.startsWith('0') ? '62' + d.slice(1) : d
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export const ORDER_STATUS: Record<string, { label: string; tone: Tone }> = {
  menunggu_pembayaran: { label: 'Menunggu pembayaran', tone: 'warn' },
  menunggu_verifikasi: { label: 'Menunggu verifikasi', tone: 'warn' },
  pembayaran_sebagian: { label: 'Pembayaran sebagian', tone: 'warn' },
  menunggu_diproses: { label: 'Menunggu diproses', tone: 'info' },
  dalam_produksi: { label: 'Dalam produksi', tone: 'info' },
  quality_control: { label: 'Quality Control', tone: 'info' },
  siap_dikemas: { label: 'Siap dikemas', tone: 'info' },
  menunggu_pembayaran_pengiriman: { label: 'Menunggu pembayaran pengiriman', tone: 'warn' },
  siap_dikirim: { label: 'Siap dikirim', tone: 'info' },
  dalam_pengiriman: { label: 'Dalam pengiriman', tone: 'info' },
  selesai: { label: 'Selesai', tone: 'ok' },
  dibatalkan: { label: 'Dibatalkan', tone: 'bad' },
}
export const ORDER_FLOW = ['menunggu_pembayaran', 'menunggu_diproses', 'dalam_produksi', 'quality_control', 'siap_dikemas', 'menunggu_pembayaran_pengiriman', 'siap_dikirim', 'dalam_pengiriman', 'selesai']

export const PAYMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  belum_dibayar: { label: 'Belum dibayar', tone: 'bad' },
  menunggu_verifikasi: { label: 'Menunggu verifikasi', tone: 'warn' },
  dibayar_sebagian: { label: 'Dibayar sebagian', tone: 'warn' },
  lunas: { label: 'Lunas', tone: 'ok' },
  ditolak: { label: 'Ditolak', tone: 'bad' },
  dikembalikan: { label: 'Dikembalikan', tone: 'neutral' },
  terverifikasi: { label: 'Terverifikasi', tone: 'ok' },
  belum_ditagih: { label: 'Belum ditagih', tone: 'neutral' },
  tidak_ada: { label: 'Tanpa biaya', tone: 'neutral' },
}

export const SHIPMENT_STATUS: Record<string, string> = {
  menunggu: 'Menunggu', dikemas: 'Dikemas', siap_dikirim: 'Siap dikirim', dalam_pengiriman: 'Dalam pengiriman', diterima: 'Diterima', dibatalkan: 'Dibatalkan',
}
export const PRICE_RULE: Record<string, string> = {
  harga_dasar: 'Harga normal', harga_kuantitas: 'Harga jumlah', harga_reseller: 'Harga reseller', harga_grosir: 'Harga grosir',
  harga_khusus: 'Harga khusus', harga_retail: 'Harga normal',
}
export const COMPLAINT_CATEGORY: Record<string, string> = {
  produk_rusak: 'Produk rusak', produk_kurang: 'Produk kurang', produk_salah: 'Produk salah', keterlambatan: 'Keterlambatan',
  kesalahan_pengiriman: 'Kesalahan pengiriman', masalah_pembayaran: 'Masalah pembayaran', lainnya: 'Lainnya',
}
export const CUSTOMER_GROUP: Record<string, string> = { retail: 'Retail', reseller: 'Reseller', grosir: 'Grosir', khusus: 'Pelanggan khusus' }
export type Tone = 'ok' | 'warn' | 'bad' | 'info' | 'neutral'

/** Menyamakan format nomor telepon dengan fungsi norm_phone di database (awalan 62, hanya angka). */
export function normPhone(v: string): string {
  const d = (v ?? '').replace(/\D/g, '')
  return d.startsWith('0') ? '62' + d.slice(1) : d.startsWith('8') ? '62' + d : d
}
