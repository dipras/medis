# LABORATORIUM MANDIRI

Sistem Rekam Medis Laboratorium dan Pemeriksaan Penunjang. Implementasi nyata modular monolith: NestJS/REST, PostgreSQL/Prisma dan React/Vite/Tailwind. Bahasa antarmuka Indonesia. Seluruh seed dan pengujian menggunakan data sintetis berlabel DEMO. Tidak ada deployment publik.

UI/UX terbaru memakai navigasi berdasarkan pekerjaan, pencarian menu Ctrl+K, dropdown bagian pemeriksaan, dan tampilan ponsel. [Rancangan Figma](https://www.figma.com/design/9yCQgmDwXa17xAAQPfDv1v?node-id=4-266) serta [panduan UI/UX](docs/UI_UX.md) tersedia untuk pengembangan berikutnya.

## Versi yang digunakan

| Komponen                    | Versi                                     |
| --------------------------- | ----------------------------------------- |
| Node.js                     | 24.21.0 (minimal 24.15, lini 24)          |
| NestJS                      | 12.1.2                                    |
| Swagger NestJS              | 12.0.2                                    |
| Prisma + adapter PostgreSQL | 7.10.0 (rilis stabil; tidak memakai 8 RC) |
| PostgreSQL Docker           | 17.6                                      |
| TypeScript                  | 6.0.3                                     |
| React / React DOM           | 19.3.0                                    |
| Vite / plugin React         | 8.3.3 / 6.1.2                             |
| Tailwind CSS                | 4.3.3                                     |
| Zod                         | 4.6.5                                     |
| PDFKit / Argon2             | 0.17.2 / 0.44.0                           |
| Playwright                  | 1.58.2                                    |

Versi lengkap terkunci di package-lock.json. Kompatibilitas mengikuti [NestJS](https://docs.nestjs.com/migration-guide), [Prisma PostgreSQL](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql), dan [Vite](https://vite.dev/guide/).

## Menjalankan lokal

Prasyarat: Node.js 24, npm dan Docker Desktop aktif. Pada PowerShell Windows gunakan npm.cmd/npx.cmd bila kebijakan sistem menolak npm.ps1.

1. Jalankan node scripts/init-local.mjs. Berkas .env dibuat dengan password acak; .env yang sudah ada tidak ditimpa.
2. Jalankan npm ci (Windows: npm.cmd ci).
3. Jalankan docker compose up -d db scanner.
4. Jalankan npm run db:generate, kemudian npm run db:migrate dan npm run db:seed.
5. Terminal API: npm run dev:api. Terminal frontend: npm run dev:web.
6. Buka http://localhost:5173. Swagger: http://localhost:3000/api/docs.

Perintah dev:api mengompilasi dan menjalankan output Nest dengan metadata decorator. Setelah mengubah sumber API, jalankan ulang perintah untuk membangun ulang. Frontend memakai hot reload Vite.

Untuk menjalankan seluruh aplikasi dalam Docker, hentikan server Node lokal agar port 3000 bebas, lalu jalankan docker compose up -d --build. Buka http://localhost:8080. Compose memakai DOCKER_APP_ORIGIN (default http://localhost:8080) yang terpisah dari APP_ORIGIN Vite. Semua port diikat ke 127.0.0.1. Database dan lampiran disimpan dalam volume. Migrasi diterapkan ketika container API mulai. Jalankan seed lokal pada langkah 4 untuk mengisi database yang sama; Compose tidak membuat akun default.

Jika koneksi registry di dalam Docker terputus, siapkan cache Linux setelah npm ci: jalankan npm run docker:cache, lalu docker compose -f docker-compose.yml -f docker-compose.offline.yml up -d --build. Cara ini memakai package-lock yang sama dan engine Prisma yang diperiksa SHA-256; pengunduhan awal cache dan base image tetap memerlukan internet. Cache .build-cache/ tidak berisi kredensial dan tidak disimpan dalam Git. Build dengan cache ini telah digunakan untuk verifikasi lokal.

Pemeriksaan container sesudah aplikasi aktif: node scripts/smoke-compose.mjs. Skrip ini hanya menerima alamat localhost, menggunakan akun DEMO.admin dari .env, dan memeriksa health, autentikasi/CSRF, pencarian, PDF, OpenAPI serta pencabutan sesi. Tidak mencetak kata sandi atau cookie.

## Akun DEMO lokal

### Membuka melalui Google Chrome di Windows

Nyalakan Docker Desktop, lalu klik dua kali `Buka-Medis-Chrome.cmd` dalam folder proyek. Peluncur menjalankan container dari image lokal yang sudah dibangun dan membuka `http://localhost:8080` di Google Chrome. Pada instalasi baru, selesaikan langkah instalasi/build di atas terlebih dahulu. Anda juga dapat mengetik alamat tersebut langsung di Chrome.

Seluruh akun sekarang memakai satu peran **Administrator** (`admin`), termasuk akun lokal `admin`, `admin 1` dan `admin 2`. Nama akun, kata sandi, status aktif, penugasan dan riwayat dipertahankan. Semua akun memiliki akses pasien, master data, input hasil/spesimen, diagnosis, rekomendasi, verifikasi/finalisasi, audit, pengguna dan backup dalam fasilitasnya.

Seed instalasi baru menyediakan `DEMO.admin`. Akun DEMO lama tetap tersedia jika sudah ada dan semuanya memakai role yang sama. Migrasi menyatukan role, mencatat perubahan pada audit dan mencabut sesi lama; pengguna perlu masuk kembali. Database dan API menolak role lain.

Kata sandi berasal dari DEMO_PASSWORD di .env lokal; tidak ada kata sandi default dalam kode. Seed menolak NODE_ENV=production, DEMO_SEED selain true, dan kata sandi kurang dari 12 karakter. Mengulang seed hanya memperbarui kata sandi akun DEMO dan mempertahankan master/pasien yang sudah ada.

## Alur utama

Masuk → Pasien → Pasien Baru → Catat Pemeriksaan → pilih tes/panel, petugas input dan **Petugas penilai** → simpan hasil dan spesimen → Kirim untuk Verifikasi → catat diagnosis/rekomendasi dan konfirmasi hasil kritis → Finalisasi → PDF/riwayat. Penilai dapat diubah melalui **Pilih / Ganti Penilai** saat draf, dengan alasan dan revisi terbaru. Semua akun dapat menjalankan alur ini.

Kategori/submodul, tes, templat dan panel dapat dihapus melalui **Master Pemeriksaan**. Dashboard juga menyediakan **Hapus tes** dan **Hapus submodul** setelah kategori dipilih. Penghapusan menghilangkan pilihan baru, menjaga hasil/laporan historis, dan menonaktifkan panel yang terdampak. Nama atau kode ganda ditolak tanpa membedakan huruf besar/kecil dan spasi; nama/kode dapat dipakai kembali setelah master dihapus.

Label spesimen: buka Pencatatan Pemeriksaan → Pengambilan dan penerimaan spesimen untuk mencari barcode dengan scanner USB/input manual, atau pilih Cetak label pada daftar/detail. PDF menyediakan A4 atau halaman label 90 × 60 mm, 1–10 salinan, dengan identitas dari versi laporan yang dipilih. Panduan ada di [docs/SPECIMEN_LABELS.md](docs/SPECIMEN_LABELS.md). Uji printer/scanner fisik dengan DEMO sebelum digunakan.

Verifikator dapat menyetujui atau mengembalikan setiap tes sesuai kategori. Pada pemeriksaan campuran, pengguna hanya menerima hasil, spesimen terkait, catatan tes dan lampiran dalam lingkupnya; PDF diberi label salinan terbatas. Seluruh tes memerlukan persetujuan sebelum laporan diterbitkan. Finalisasi sekaligus menyetujui tes yang belum disetujui hanya dalam kewenangan pengguna yang mengonfirmasi. Koreksi nama/identitas/tanggal lahir/jenis kelamin mengembalikan pemeriksaan belum final ke draf, memperbarui rujukan dari definisi yang tersimpan, dan membatalkan persetujuan. Membuka revisi juga memakai konteks pasien terbaru tanpa menulis ulang versi final sebelumnya. Penyuntingan draf membatalkan seluruh persetujuan, dan jejak tinjauan sebelumnya tetap immutable. Catatan verifikator dengan lingkup terbatas wajib terkait tes. Versi lama yang dibuat sebelum verifikasi per tes tetap menunjukkan pengesah seluruh laporan.

Hasil final hanya baca. Buat Revisi memerlukan alasan dan membuka draf baru; finalisasi berikutnya menambah versi. Versi lama dan identitas pasien pada saat pengesahan tetap tersimpan. Laporan draf memiliki watermark DRAFT. Hasil belum tersedia, tidak diperiksa dan sampel ditolak mempunyai status berbeda; hasil negatif tetap hasil tersedia.

Untuk hasil mitra: pilih sumber eksternal dan fasilitas pelaksana, isi nomor/tanggal laporan dan penanggung jawab, lalu unggah laporan asli terkait tes sebelum finalisasi. Pengesahan internal adalah verifikasi pencatatan.

Semua akun menggunakan dashboard Ringkasan dan sepuluh menu yang sama. Dashboard menampilkan pasien, draf, antrean verifikasi, laporan final serta pilihan Tes Darah, Laboratorium Lainnya, Radiologi dan Tes Penunjang dari master aktif.

Pilihan submodul pada seluruh halaman memakai dropdown **Tampilkan**. Deretan tab horizontal, tab tambahan Master Data dan daftar submodul berulang di sidebar dihapus. Pencarian, status, tanggal, kategori dan penugasan tetap tersedia sebagai filter. Pilihan dipertahankan pada alamat halaman, misalnya `#/reports/letters`. Panduan akun: [docs/CLINICAL_ROLES.md](docs/CLINICAL_ROLES.md).

Submodul kini memiliki navigasi dan halaman tersendiri: 23 kategori laboratorium, delapan radiologi, delapan penunjang lain, daftar kerja rujukan/spesimen/hasil mitra/notifikasi kritis/catatan/lampiran, kelompok laporan, master, pengguna/audit/operasi serta akun/sesi. Kategori tambahan muncul otomatis. Daftar dan peta tindakan tersedia di [docs/SUBMODULES.md](docs/SUBMODULES.md). Spesimen draf dapat diperbarui saat diterima; laporan final dan versi sebelumnya tetap terkunci. Pasien ganda ditampilkan untuk ditinjau tanpa penggabungan otomatis.

Master Data menyediakan kategori, tes, panel, templat, fasilitas dan praktisi. Komposisi panel dapat diubah dengan versi dan arsip immutable; fasilitas/praktisi dapat diperbarui. Definisi tes menyimpan parameter, satuan/metode, jenis spesimen dan nilai rujukan; perubahan tes membuat versi baru. Parameter mendukung beberapa aturan nilai rujukan, dengan usia kalender (tahun/bulan/minggu/hari lengkap), jenis kelamin, metode, alat, konteks, batas usia maksimum inklusif/eksklusif dan prioritas. Prioritas tertinggi yang cocok dipilih; dua aturan cocok dengan prioritas sama ditolak. Usia dihitung menurut FACILITY_TIMEZONE (default Asia/Jakarta); ulang tahun 29 Februari memakai 28 Februari pada tahun nonkabisat dan akhir bulan memakai hari terakhir bulan. Kebijakan ini tersimpan dalam snapshot dan perlu disetujui fasilitas. Jika aturan tidak cocok, hasil menampilkan tidak ada rujukan yang berlaku. Tidak ada konversi satuan atau analisis klinis otomatis.

## Asisten AI lokal

Asisten Ringkasan Hasil mendukung pemeriksaan data, pencarian pedoman lokal yang disetujui, serta draf ringkasan melalui Ollama. Pemrosesan AI sepenuhnya lokal; penilai meninjau sebelum menyimpan interpretasi. Instalasi model: npm run ai:setup. Panduan: [docs/LOCAL_AI.md](docs/LOCAL_AI.md). Ringkasan terstruktur tetap tersedia jika model belum siap.

## Pengujian dan build

- npm run test:prepare membuat database terpisah berakhiran \_test, menerapkan migrasi dan seed DEMO; tidak menghapus database aplikasi.
- npm test menjalankan pengujian API terhadap PostgreSQL nyata dan pemindai lokal. Jalankan docker compose up -d db scanner dahulu; scanner harus healthy.
- npm run test:backup-crypto menguji autentikasi enkripsi, berkas kosong, kunci salah dan berkas yang dimanipulasi.
- npm run test:ui menjalankan Chrome headless untuk alur pasien→hasil→finalisasi→revisi→PDF, pembuatan master, navigasi responsif/axe/keyboard dan pratinjau gambar. Chrome harus terpasang. Jika memakai Chromium Playwright, jalankan npx playwright install chromium dan hapus channel: chrome di playwright.config.ts.
- npm run test:restore memulihkan backup DB uji ke DB baru, membandingkan jumlah pasien/pemeriksaan/versi/lampiran/audit dan hash lampiran.
- npm run lint, npm run typecheck, npm run build.

Server localhost:3001 dan :5173 harus bebas untuk uji browser. API pengujian memakai port 3001; Vite mengarah ke API tersebut melalui API_PROXY_TARGET sehingga API Docker pada port 3000 tetap berjalan. Pengembangan biasa tetap memakai proxy port 3000. Uji UI memakai .env.test dan database pengujian. Screenshot DEMO ada di artifacts/dashboard-{1440,768,375}.png dan hasil axe di artifacts/accessibility.json; keduanya diabaikan Git. Laporan HTML Playwright ada di playwright-report. Ringkasan pemeriksaan: [docs/QA.md](docs/QA.md). Bukti terakhir dan batas pengujian dicatat di docs/QA.md; hasil otomatis tidak menggantikan UAT klinis atau pemeriksaan screen reader manual.

## Backup dan restore

Backup format 2 mengenkripsi database, manifest dan setiap lampiran dengan AES-256-GCM. pg_dump dan inventaris lampiran memakai snapshot transaksi PostgreSQL yang sama. Semua berkas harus tersedia dan SHA-256/ukurannya harus sesuai database. ready.json dibuat hanya setelah seluruh backup berhasil. Direktori backup yang sudah ada tidak ditimpa; berkas kerja sementara dihapus. Lampiran yang belum masuk snapshot tidak diikutkan.

Untuk API Node lokal: npm run backup. Untuk API Compose di PowerShell: set $env:BACKUP_STORAGE_MODE='docker', lalu npm run backup; skrip menyalin volume sendiri tanpa menghentikan layanan. Kunci 32 byte disimpan di private/keys/backup.key atau BACKUP_KEY_FILE; pada Windows berkas ini berupa envelope DPAPI untuk akun Windows pemiliknya. Kunci lama dimigrasikan tanpa rotasi sehingga arsip sebelumnya tetap dapat dipulihkan. Drive D instalasi ini memakai exFAT dan tidak mendukung ACL NTFS; perlindungan kunci menggunakan DPAPI, bukan klaim pembatasan ACL. Pada sistem selain Windows, berkas kunci memakai mode 0600.

Cadangkan kunci secara terpisah dengan `powershell -NoProfile -File scripts/backup-key.ps1 -Action export -File 'E:\medis-recovery.key'` (ganti lokasi dengan media pemulihan Anda). Skrip meminta frasa sandi minimal 16 karakter tanpa menampilkannya dan mengenkripsi kunci dengan scrypt/AES-GCM. Simpan berkas ekspor dan frasa sandi di tempat terpisah. Di instalasi baru atau akun Windows lain, gunakan `-Action import` dengan berkas yang sama dan frasa sandinya; impor menolak menimpa kunci instalasi yang sudah ada. DPAPI memerlukan akun Windows asal; menyalin berkas DPAPI saja tidak cukup untuk pemulihan di akun lain. Backup tidak dapat dipulihkan tanpa kunci. Kunci maupun ekspornya bukan bagian arsip backup.

Pekerja backup berjalan di host melalui scripts/start-backup-worker.ps1. scripts/install-backup-task.ps1 memasangnya saat login sebagai pengguna dengan hak terbatas. Peluncur Chrome juga memastikan pekerja berjalan; lock mencegah duplikasi. Jadwal default 24 jam dapat diatur di Pengguna dan Pengaturan, bersama tombol Cadangkan Sekarang dan riwayat status. Pekerja tidak menghapus backup lama. Komputer harus menyala, pengguna masuk, dan Docker aktif; kegagalan ditampilkan pada status. Hentikan tugas melalui Task Scheduler jika tidak ingin backup otomatis.

Restore selalu menuju database baru dan direktori lampiran baru. Buat DB kosong melalui docker compose exec -T db createdb -U mandiri <db_baru>. Set RESTORE_DATABASE_URL melalui environment (kredensial dari .env) dan RESTORE_STORAGE ke direktori baru. Jalankan node scripts/restore.mjs <backup-dir>. Kunci/tag/hash seluruh berkas diperiksa sebelum database ditulis; pg_restore memakai satu transaksi. Database aplikasi aktif dan DB berisi tabel ditolak. Arahkan aplikasi ke hasil restore hanya setelah tinjauan jumlah data/laporan. Untuk arsip format 1 lama milik fasilitas, jalankan node scripts/convert-legacy-backup.mjs <folder_lama> <folder_baru>. Skrip membaca inventaris dari dump tanpa menjalankan SQL, memeriksa hash semua lampiran, dan menghasilkan format 2 terenkripsi. Arsip asli tidak diubah. Konversi tidak dapat mengautentikasi asal arsip plaintext lama; gunakan hanya salinan yang dipercaya.

Uji pemulihan berkala dengan npm run test:restore; uji mencakup jumlah entitas, hash lampiran, penolakan kunci salah/backup rusak/lampiran hilang.

## Pemindai berkas dan HTTPS lokal

Compose menjalankan ClamAV resmi lokal dengan database signature dalam volume. PDF/PNG/JPEG/WAV/DICOM tetap diperiksa signature dan batas 10 MB, kemudian dikirim ke pemindai lewat INSTREAM sebelum disimpan. Pemindai gagal/tidak tersedia menghasilkan 503 dan tidak menyimpan unggahan. Port scanner hanya terikat 127.0.0.1 untuk pengujian lokal. Mode Node development tanpa CLAMAV_HOST tetap dapat dipakai; produksi mewajibkan pemindai. [Protokol ClamAV](https://docs.clamav.net/manual/Usage/ClamdProtocol.html) dan [image resmi](https://docs.clamav.net/manual/Installing/Docker.html).

Gateway Caddy menyediakan https://localhost:8443 dengan CA lokal yang dipersistenkan dalam volume. Profil: docker compose -f docker-compose.yml -f docker-compose.https.yml --profile https up -d --no-build --wait. Profil mengaktifkan cookie Secure, origin HTTPS dan mematikan Swagger. Sertifikat publik: private/medis-local-root.crt; kepercayaan CA pada Windows harus diberikan pengguna secara eksplisit. Konfigurasi tidak melewati validasi sertifikat Chrome. [HTTPS lokal Caddy](https://caddyserver.com/docs/automatic-https#local-https). Akses LAN belum dibuka tanpa pilihan alamat/jaringan pengguna.

## Temuan dan perbaikan frontend

Hasil pemeriksaan frontend Desember 2026. Typecheck, lint dan build sudah lulus sebelumnya, sehingga temuan berupa bug logika saat aplikasi dipakai dan ketidaksesuaian batasan antara frontend dan validasi backend.

| No | Temuan | Dampak | Perbaikan | Berkas |
| --- | --- | --- | --- | --- |
| 1 | Menyimpan satu hasil tes memuat ulang seluruh halaman detail | Isian tes lain yang belum disimpan hilang tanpa peringatan; halaman melompat ke atas | Data lama tetap ditampilkan selama memuat ulang sehingga editor lain tidak di-unmount; gulir ke bagian hanya sekali | `RecordDetail.tsx` |
| 2 | Navigasi memakai `replaceState` tanpa penanganan `popstate`; detail tidak punya alamat | Tombol Back/Forward browser keluar dari aplikasi; refresh di detail kembali ke ringkasan | Navigasi memakai `pushState`, ada penanganan `popstate`, detail memakai alamat `#/detail/<id>`, alamat dipertahankan setelah login | `App.tsx`, `submodules.ts` |
| 3 | Konflik revisi (409) tidak memuat revisi terbaru | Setiap percobaan simpan berikutnya gagal sampai halaman di-refresh | Respons 409 memicu muat ulang data di latar belakang tanpa membuang isian formulir, disertai pesan yang jelas | `App.tsx`, `ui.tsx` |
| 4 | Pilihan parameter kualitatif langsung difilter saat mengetik | Enter menghapus baris baru; pilihan kedua tidak dapat diketik | Teks disimpan apa adanya, dirapikan saat dikirim | `Master.tsx` |
| 5 | Aturan hasil kritis mewajibkan satuan/metode tidak kosong | Parameter tanpa satuan (mis. INR) selalu ditolak "Input tidak valid" | Skema backend menerima satuan/metode kosong | `catalog.ts` |
| 6 | Mengedit akun sendiri mencabut semua sesi, termasuk sesi aktif | Administrator tiba-tiba keluar tanpa pemberitahuan dan semua permintaan gagal | Sesi yang sedang dipakai dipertahankan | `admin.ts` |
| 7 | Kolom opsional pasien yang dikosongkan tidak dikirim | Nomor identitas/kontak/wali/alamat lama tetap tersimpan walau "berhasil" | Kolom kosong disimpan sebagai `null` | `patients.ts` |
| 8 | Batas tanggal lahir memakai tanggal UTC | Bayi lahir hari ini tidak dapat didaftarkan pukul 00:00–06:59 WIB | Frontend memakai tanggal lokal, backend memakai FACILITY_TIMEZONE | `Patients.tsx`, `validation.ts` |
| 9 | "Buat versi baru" pedoman AI menyalin kategori yang sudah dihapus dan memakai versi baris + 1 | Simpan ditolak "Kategori pedoman tidak ditemukan" atau "Kode atau nomor telah digunakan" | Kategori yang tidak ada dibuang; versi = versi tertinggi kode tersebut + 1 | `AiGuidelines.tsx` |
| 10 | `download()` selalu membaca error sebagai JSON | Error proxy tampil "Unexpected token '<'"; sesi kedaluwarsa tidak mengarahkan ke login | Penanganan error sama dengan `api()` memakai `ApiError` | `api.ts` |
| 11 | Halaman paginasi tidak disesuaikan setelah item dihapus | Daftar kosong dengan "Halaman 3 dari 2" | Nomor halaman dibatasi ke jumlah halaman yang ada | `Master.tsx`, `ExaminationModules.tsx` |
| 12 | Isian wajib berisi spasi saja lolos validasi HTML | Server menolak dengan "Input tidak valid" tanpa menyebut kolom | Penjaga formulir global menandai kolom tersebut sebelum dikirim | `form-guard.ts`, `main.tsx` |
| 13 | Batas panjang input tidak sama dengan backend (200 karakter) | Teks panjang gagal dengan pesan umum | `maxLength` disesuaikan pada pencarian, alasan penilai, konfirmasi hasil kritis dan rujukan | `Records.tsx`, `Worklists.tsx`, `Patients.tsx`, `DoctorAssignment.tsx`, `ResultEditor.tsx`, `RecordDetail.tsx` |
| 14 | Daftar dokter pengirim pada form rujukan tidak difilter per fasilitas | Pasangan dokter–fasilitas yang berbeda ditolak server | Daftar dokter mengikuti fasilitas pengirim yang dipilih | `RecordDetail.tsx` |
| 15 | Riwayat pasien menampilkan "Datang sendiri" untuk rujukan tanpa unit | Informasi rujukan menyesatkan | Label mengikuti jenis rujukan | `Patients.tsx` |
| 16 | Daftar pengguna yang gagal dimuat tidak punya tombol coba lagi | Pengguna harus memuat ulang halaman | Tombol "Coba lagi" ditambahkan | `Settings.tsx` |

Batasan yang masih berlaku: bila pengguna lain mengubah tes yang sama, editor tes tersebut memuat data terbaru dan isiannya diganti; formulir master yang sudah terbuka perlu ditutup dan dibuka ulang setelah konflik; isian spasi pada kolom opsional masih dapat ditolak server.

## Struktur dan API

- apps/api/src/common: database, sesi/otorisasi, validasi, OpenAPI.
- apps/api/src/modules: pasien, katalog, pemeriksaan, laporan/lampiran, akun/audit.
- apps/web/src: antarmuka dan klien API.
- prisma: skema, migrasi SQL (termasuk sequence dan proteksi snapshot/audit immutable), seed.
- scripts: konfigurasi lokal, persiapan uji, backup/restore dan bootstrap administrator.
- docs/SCOPE.md: lingkup dan asumsi. docs/API.md: kontrak dan status error.

## Batasan dan tinjauan sebelum penggunaan nyata

Implementasi lokal ini belum dinyatakan siap produksi atau patuh regulasi. Katalog, metode, satuan, templat, nilai rujukan dan ambang kritis DEMO harus ditinjau penanggung jawab. Ambang kritis tidak diberikan seed.

Tidak ada diagnosis/pengobatan otomatis, perhitungan eGFR, konversi satuan, interpretasi kepekaan otomatis, PACS atau viewer DICOM diagnostik. Pratinjau gambar adalah tampilan lampiran. PDF memakai font Latin standar; kebutuhan karakter di luar cakupan font memerlukan font tambahan. Pengesahan akun internal bukan tanda tangan elektronik tersertifikasi.

Sebelum penggunaan nyata: tinjau kebijakan lingkup per organisasi/kategori/penugasan, retensi dan akses audit, retensi/rotasi kunci backup, kepercayaan TLS, akun unik serta tinjauan keamanan. NODE_ENV=production mewajibkan APP_ORIGIN HTTPS dan cookie Secure. Untuk bootstrap tanpa seed DEMO, siapkan ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_NAME dan ORGANIZATION_NAME melalui environment, lalu npm run create:admin. Administrator membuat akun klinis dan lingkupnya melalui UI; tidak ada kewenangan klinis otomatis.

Billing, kasir, farmasi, stok, antrean dan klaim tidak termasuk lingkup.
