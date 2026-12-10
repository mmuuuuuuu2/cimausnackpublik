// Edge Function: login admin (email + PIN 6 digit) dengan penguncian 15 menit setelah 5 kali gagal.
// Pencatatan percobaan memakai service_role di server, sehingga tidak bisa dilewati dengan refresh halaman.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405)

  let email = ''
  let pin = ''
  try {
    const body = await req.json()
    email = String(body.email ?? '').trim().toLowerCase()
    pin = String(body.pin ?? '')
  } catch {
    return json({ error: 'INVALID' }, 400)
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(pin)) {
    return json({ error: 'INVALID', message: 'Email atau PIN tidak valid.' }, 400)
  }

  const url = Deno.env.get('SUPABASE_URL')!
  const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false } })
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null

  const { data: lock, error: lockErr } = await service.rpc('login_lock_status', { p_email: email, p_ip: ip })
  if (lockErr) return json({ error: 'SERVER', message: 'Layanan login belum siap. Pastikan migrasi SQL sudah dijalankan.' }, 500)
  if (lock.locked) {
    return json({ error: 'LOCKED', retry_after_seconds: lock.retry_after_seconds,
      message: 'Terlalu banyak percobaan gagal. Coba lagi beberapa menit lagi.' }, 429)
  }

  const { data, error } = await anon.auth.signInWithPassword({ email, password: pin })
  let allowed = false
  if (!error && data.session) {
    const { data: au } = await service.from('admin_users').select('is_active').eq('user_id', data.user.id).maybeSingle()
    allowed = !!au?.is_active
  }
  await service.rpc('login_record', { p_email: email, p_ip: ip, p_success: allowed })

  if (!allowed || !data?.session) {
    // Pesan sama untuk email tidak terdaftar, PIN salah, atau bukan admin.
    return json({ error: 'INVALID_CREDENTIALS', message: 'Email atau PIN tidak cocok.',
      remaining_attempts: Math.max((lock.remaining_attempts ?? 5) - 1, 0) }, 401)
  }
  return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
})
