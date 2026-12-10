import { useQuery } from '@tanstack/react-query'
import { rpc } from './api'
import { publicUrl } from './supabase'

export interface PaymentMethodPublic { id: string; name: string; kind: string; fee_type: 'fixed' | 'percent'; fee_value: number; min_fee: number; max_fee: number | null; note: string | null }
export interface Banner { id: string; title: string | null; subtitle: string | null; button_label: string | null; button_link: string | null; desktop_path: string | null; mobile_path: string | null }
export interface Announcement { id: string; title: string; body: string | null; image_path: string | null; placement: string }
export interface SiteData {
  settings: {
    identity?: Record<string, string>
    assets?: Record<string, string | null>
    website?: { status: 'aktif' | 'ditutup'; closed_title: string; closed_message: string; reopen_estimate: string }
    delivery_public?: { pickup_enabled: boolean; pickup_note: string; shipping_note: string }
    dp_rule?: { enabled: boolean; percent: number; min_amount: number }
    policies?: { sections: { title: string; body: string }[] }
  }
  banners: Banner[]
  announcements: Announcement[]
  payment_methods: PaymentMethodPublic[]
}

export function useSite() {
  return useQuery({ queryKey: ['public_site'], queryFn: () => rpc<SiteData>('public_site'), staleTime: 60_000 })
}

export const FALLBACK = {
  logo: '/brand/logo-160.webp',
  logoLarge: '/brand/logo-512.webp',
  hero: '/brand/hero-banner.webp',
  heroMobile: '/brand/hero-banner-mobile.webp',
  mascot: '/brand/maskot-640.webp',
}

export function logoUrl(site: SiteData | undefined, which: 'header' | 'footer' = 'header') {
  const p = site?.settings.assets?.[which === 'header' ? 'logo_header_path' : 'logo_footer_path']
  return publicUrl(p) ?? FALLBACK.logo
}

export function feeFor(m: PaymentMethodPublic, base: number): number {
  let fee = m.fee_type === 'percent' ? Math.round((base * m.fee_value) / 100) : Math.round(m.fee_value)
  if (fee > 0) {
    if (m.min_fee > 0 && fee < m.min_fee) fee = m.min_fee
    if (m.max_fee != null && fee > m.max_fee) fee = m.max_fee
  }
  return Math.max(fee, 0)
}
