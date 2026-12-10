import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { loginMode, supabase, supabaseAnonKey, supabaseUrl } from './supabase'
import { friendlyError, rpc } from './api'

export interface Profile {
  user_id: string
  email: string
  full_name: string | null
  role: 'owner' | 'admin' | 'staff'
  permissions: Record<string, { view: boolean; edit: boolean }>
}

interface AuthState {
  loading: boolean
  profile: Profile | null
  can: (module: string, action?: 'view' | 'edit') => boolean
  login: (email: string, pin: string) => Promise<void>
  logout: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export class LoginError extends Error {
  retryAfter?: number
  constructor(message: string, retryAfter?: number) { super(message); this.retryAfter = retryAfter }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [profile, setProfile] = useState<Profile | null>(null)

  const loadProfile = useCallback(async () => {
    const { data } = await supabase.auth.getSession()
    if (!data.session) { setProfile(null); return }
    try {
      const p = await rpc<Profile | null>('my_profile')
      setProfile(p)
      if (!p) await supabase.auth.signOut()
    } catch { setProfile(null) }
  }, [])

  useEffect(() => {
    let alive = true
    loadProfile().finally(() => alive && setLoading(false))
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setProfile(null)
    })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [loadProfile])

  const can = useCallback((module: string, action: 'view' | 'edit' = 'view') => {
    if (!profile) return false
    if (profile.role === 'owner') return true
    const p = profile.permissions[module]
    return Boolean(p && (action === 'view' ? p.view : p.edit))
  }, [profile])

  const login = useCallback(async (email: string, pin: string) => {
    if (loginMode === 'direct') {
      const { error } = await supabase.auth.signInWithPassword({ email, password: pin })
      if (error) throw new LoginError('Email atau PIN tidak cocok.')
    } else {
      let res: Response
      try {
        res = await fetch(`${supabaseUrl}/functions/v1/admin-login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: supabaseAnonKey, Authorization: `Bearer ${supabaseAnonKey}` },
          body: JSON.stringify({ email, pin }),
        })
      } catch { throw new LoginError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.') }
      const body = await res.json().catch(() => ({}))
      if (res.status === 404) throw new LoginError('Fungsi login belum dipasang di Supabase. Lihat PANDUAN-INSTALASI.md bagian Edge Function.')
      if (!res.ok) throw new LoginError(body.message ?? 'Login gagal. Coba lagi.', body.retry_after_seconds)
      const { error } = await supabase.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token })
      if (error) throw new LoginError(friendlyError(error))
    }
    const p = await rpc<Profile | null>('my_profile')
    if (!p) { await supabase.auth.signOut(); throw new LoginError('Email atau PIN tidak cocok.') }
    setProfile(p)
  }, [])

  const logout = useCallback(async () => {
    await supabase.auth.signOut()
    setProfile(null)
  }, [])

  const value = useMemo(() => ({ loading, profile, can, login, logout }), [loading, profile, can, login, logout])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth harus di dalam AuthProvider')
  return v
}
