import { supabase, type Bucket } from './supabase'
import { friendlyError } from './api'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const MAX_BYTES = 5 * 1024 * 1024

export interface PrepareOptions { aspect?: number; maxSide?: number; crop?: boolean; offsetX?: number; offsetY?: number }

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File gambar tidak dapat dibaca.')) }
    img.src = url
  })
}

/** Mengecilkan dan (opsional) memotong gambar di browser agar unggahan dari HP tetap ringan. */
export async function prepareImage(file: File, opt: PrepareOptions = {}): Promise<Blob> {
  const { aspect, maxSide = 1600, crop = true, offsetX = 0.5, offsetY = 0.5 } = opt
  const img = await loadImage(file)
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight
  if (aspect && crop) {
    const cur = sw / sh
    if (cur > aspect) { const w = sh * aspect; sx = (sw - w) * offsetX; sw = w }
    else { const h = sw / aspect; sy = (sh - h) * offsetY; sh = h }
  }
  const scale = Math.min(1, maxSide / Math.max(sw, sh))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(sw * scale)
  canvas.height = Math.round(sh * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Browser tidak mendukung pengolahan gambar.')
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  const blob: Blob | null = await new Promise((r) => canvas.toBlob(r, 'image/webp', 0.86))
  if (!blob) throw new Error('Gagal memproses gambar.')
  return blob
}

export function validateFile(file: File, allowPdf = false): string | null {
  const ok = IMAGE_TYPES.includes(file.type) || (allowPdf && file.type === 'application/pdf')
  if (!ok) return allowPdf ? 'Gunakan file JPG, PNG, WEBP, atau PDF.' : 'Gunakan file JPG, PNG, atau WEBP.'
  if (file.size > 12 * 1024 * 1024) return 'Ukuran file terlalu besar (maksimal 12 MB).'
  return null
}

const rand = () => crypto.randomUUID()

export interface UploadResult { path: string; size: number; mime: string }

/** Unggah ke Supabase Storage. Kegagalan dilempar sebagai Error, tidak pernah dianggap berhasil. */
export async function uploadBlob(bucket: Bucket, folder: string, blob: Blob, ext: string, fileName?: string): Promise<UploadResult> {
  const path = `${folder ? folder + '/' : ''}${rand()}.${ext}`
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: blob.type || undefined, upsert: false, cacheControl: '31536000' })
  if (error) throw new Error(friendlyError(error))
  if (bucket === 'public-assets' || bucket === 'documents') {
    const { data: u } = await supabase.auth.getUser()
    await supabase.from('media_assets').insert({
      bucket, path, file_name: fileName ?? path.split('/').pop(), mime_type: blob.type, size_bytes: blob.size,
      kind: blob.type.startsWith('image/') ? 'image' : 'document', uploaded_by: u.user?.id,
    })
  }
  return { path, size: blob.size, mime: blob.type }
}

/** Unggah gambar dari input file: validasi, perkecil, lalu simpan. */
export async function uploadImage(bucket: Bucket, folder: string, file: File, opt: PrepareOptions = {}): Promise<UploadResult> {
  const bad = validateFile(file)
  if (bad) throw new Error(bad)
  const blob = await prepareImage(file, opt)
  if (blob.size > MAX_BYTES) throw new Error('Gambar masih terlalu besar setelah dikecilkan. Pilih gambar lain.')
  return uploadBlob(bucket, folder, blob, 'webp', file.name)
}

/** Bukti pembayaran atau dokumen: gambar dikecilkan, PDF diunggah apa adanya. */
export async function uploadProof(bucket: Bucket, folder: string, file: File): Promise<UploadResult> {
  const bad = validateFile(file, true)
  if (bad) throw new Error(bad)
  if (file.type === 'application/pdf') {
    if (file.size > MAX_BYTES) throw new Error('PDF terlalu besar (maksimal 5 MB).')
    return uploadBlob(bucket, folder, file, 'pdf', file.name)
  }
  return uploadImage(bucket, folder, file, { maxSide: 1800 })
}

export async function removeFile(bucket: Bucket, path: string) {
  const { error } = await supabase.storage.from(bucket).remove([path])
  if (error) throw new Error(friendlyError(error))
  await supabase.from('media_assets').delete().eq('bucket', bucket).eq('path', path)
}
