import { FALLBACK } from '@/lib/site'

export function SetupScreen() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-center gap-5 px-4 py-10">
      <img src={FALLBACK.logoLarge} alt="CIMAU SNACK" width={96} height={96} className="h-24 w-24 object-contain" />
      <h1 className="text-2xl">Koneksi Supabase belum diatur</h1>
      <p className="text-slate2">Aplikasi sudah terpasang, tetapi belum tahu ke mana harus menyimpan data. Isi dua variabel lingkungan berikut, lalu build ulang atau deploy ulang.</p>
      <pre className="overflow-x-auto rounded-card border border-silver bg-white p-4 text-sm">{`VITE_SUPABASE_URL=https://<id-proyek>.supabase.co\nVITE_SUPABASE_ANON_KEY=<anon public key>`}</pre>
      <p className="text-sm text-steel">Untuk menjalankan di komputer, salin <code>.env.example</code> menjadi <code>.env</code>. Di Netlify, isi di Site configuration, Environment variables. Langkah lengkap ada di PANDUAN-INSTALASI.md. Jangan pernah memakai service_role key di sini.</p>
    </main>
  )
}
