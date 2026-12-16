# Multimedia Journal · Latihan 1 dan 12

## Menyiapkan proyek multimedia-journal

1. Buka [SQL Editor proyek](https://supabase.com/dashboard/project/qlgurshbidprmtcwguoj/sql/new). Tempel seluruh isi `supabase/setup.sql` dari baris pertama hingga `commit;`. Klik **Run** sekali. Skrip untuk proyek baru ini berhenti jika nama objek sudah ada. Jika muncul konflik, jangan hapus tabel atau bucket. Periksa pesan galatnya.
2. Buka **Project Settings → Data API** atau **Integrations → Data API**. Pastikan Data API aktif dan skema `public` tersedia. Biarkan akses otomatis tabel baru nonaktif. Jangan mengekspos `mj_private`. SQL memberikan hak kolom dan operasi secara eksplisit kepada `authenticated`, termasuk pengunjung yang masuk secara anonim.
3. Di **Storage → Buckets**, periksa `mj01-media` dan `mj12-media`. Keduanya dibuat SQL, privat, maksimum 5 MiB per file. Pastikan batas global setidaknya 5 MiB. Jangan membuat kebijakan baca atau tulis publik. Jika ada kebijakan Storage lama yang mengizinkan akses lintas bucket, tinjau sebelum pengujian.
4. Buat widget **Managed** di Cloudflare Turnstile. Tambahkan hostname `latihan-muhammad-assegaf.vercel.app` dan `localhost` untuk tes. Isi hanya Site Key publik di `exercises/latihan-12/config.js` pada variabel `turnstileSiteKey`. Latihan 1 membaca konfigurasi yang sama. Sesudah tes hapus hostname lokal dari widget produksi jika sudah tidak diperlukan.
5. Di **Authentication → Bot and Abuse Protection**, aktifkan CAPTCHA, pilih **Turnstile**, masukkan Secret Key widget langsung di dashboard lalu simpan. Jangan simpan Secret Key dalam Git. Di **Authentication → Rate Limits**, pertahankan pembatasan login anonim per IP. Pantau konsumsi Storage dan egress. Kuota per pengguna dapat dimulai ulang dengan sesi anonim baru.
6. Di **Authentication → Sign In / Providers**, aktifkan **Allow anonymous sign-ins** dan pastikan pendaftaran pengguna baru diizinkan. Simpan. Tidak perlu membuat akun manual. URL callback OAuth tidak diperlukan untuk login ini.
7. Jalankan kueri pemeriksaan di bawah pada tab SQL Editor terpisah. Hasilnya harus berisi dua tabel dengan RLS aktif, hak baca aktif, dan dua bucket privat dengan batas 5242880 byte.

```sql
select c.relname, c.relrowsecurity as rls,
       has_table_privilege('authenticated', c.oid, 'SELECT') as can_read,
       has_column_privilege('authenticated', c.oid, 'title', 'INSERT') as can_insert_title,
       b.id as bucket, b.public, b.file_size_limit
from pg_class c
join storage.buckets b on b.id = case c.relname
  when 'assets' then 'mj01-media' when 'multimedia' then 'mj12-media' end
where c.relnamespace='public'::regnamespace;
```

## Pengujian

Buka website melalui HTTP di localhost atau HTTPS di domain produksi. Di browser biasa, unggah gambar dan audio di Latihan 1, lalu video atau PDF di Latihan 12. Muat ulang, ubah judul atau ganti file di Latihan 12, dan periksa unduhan PDF. Di browser privat baru, daftar seharusnya kosong. Hapus berkas uji dari sesi pembuatnya.

File dan metadata disimpan di Supabase. Browser menyimpan sesi pengunjung. Menghapus data browser, berganti domain atau membuka profil baru membuat koleksi lama tidak dapat diakses dari sesi baru. Hapus file dari aplikasi sebelum membuang sesi. Tautan baca privat berlaku satu jam dan bisa dipakai siapa pun yang memiliki tautan selama masa berlakunya. Muat ulang untuk memperbarui tautan.

Batas per sesi adalah 20 data per latihan ditambah satu slot Storage sementara untuk penggantian. Pantau objek tanpa referensi yang mungkin tertinggal setelah koneksi terputus. Gunakan Storage API atau dashboard untuk membersihkan objek setelah memverifikasi kepemilikannya. Jangan menghapus baris storage.objects melalui SQL.

Jika CAPTCHA gagal, periksa kesesuaian hostname, pasangan kunci dan pemblokir skrip. Jika muncul kesalahan izin, periksa hasil kueri, aktivasi Data API, dan pengaturan login anonim. Hindari menonaktifkan RLS untuk memperbaiki masalah akses.
