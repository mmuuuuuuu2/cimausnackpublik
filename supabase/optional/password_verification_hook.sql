-- OPSIONAL: penguncian di level Supabase Auth (Auth Hook "Password verification").
-- Berguna karena Edge Function admin-login tidak bisa mencegah orang memanggil endpoint Auth Supabase
-- secara langsung. Dengan hook ini, setiap percobaan password (dari mana pun) ikut dihitung.
-- Ketersediaan hook ini bergantung paket Supabase Anda. Skrip ini belum diuji di project nyata,
-- ikuti contoh resmi Supabase Auth Hooks. Aktifkan di Authentication > Hooks setelah menjalankannya.

create or replace function public.hook_password_verification(event jsonb) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare
  v_email text; v_status jsonb;
begin
  select email into v_email from auth.users where id = (event->>'user_id')::uuid;
  if v_email is null then return jsonb_build_object('decision', 'continue'); end if;
  v_status := public.login_lock_status(v_email, null);
  if (v_status->>'locked')::boolean then
    return jsonb_build_object('decision', 'reject', 'message', 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.');
  end if;
  if (event->>'valid')::boolean = false then
    perform public.login_record(v_email, null, false);
  end if;
  return jsonb_build_object('decision', 'continue');
end $$;

grant execute on function public.hook_password_verification(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_password_verification(jsonb) from authenticated, anon, public;
grant execute on function public.login_lock_status(text, text), public.login_record(text, text, boolean) to supabase_auth_admin;
