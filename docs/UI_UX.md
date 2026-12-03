# UI/UX Medis Mandiri

Pembaruan 27 November 2026 memakai tampilan terang, warna utama teal, teks yang lebih besar, jarak antarbagian yang konsisten, dan kontrol utama dengan tinggi minimal 44 piksel.

Desain yang dapat diedit tersedia di [Figma — Medis Mandiri](https://www.figma.com/design/9yCQgmDwXa17xAAQPfDv1v?node-id=4-266). File berisi enam rancangan: ringkasan desktop, daftar pasien, detail pemeriksaan dengan AI, ringkasan ponsel, halaman masuk, serta formulir pasien baru. Komponen Button/Input Field memakai Simple Design System; navigasi, metrik, modul dan baris pasien memakai komponen lokal. Warna, jarak, radius serta tipografi memiliki token/style. Seluruh contoh identitas pada Figma merupakan data DEMO.

## Navigasi

Sepuluh menu tetap tersedia, dikelompokkan menurut pekerjaan:

| Kelompok | Menu |
| --- | --- |
| Pekerjaan utama | Ringkasan, Pasien, Pencatatan Pemeriksaan, Verifikasi |
| Hasil pemeriksaan | Hasil Laboratorium, Hasil Radiologi, Hasil Penunjang Lain, Dokumen dan Laporan |
| Pengaturan | Master Data, Pengguna dan Pengaturan |

Submodul tetap dipilih melalui dropdown **Tampilkan**. Pencarian **Temukan menu…** dapat dibuka dengan klik atau **Ctrl+K** (macOS: Cmd+K). Ketik nama menu, tekan Enter untuk membuka hasil pertama, atau ArrowDown untuk memindahkan fokus ke hasil. Escape menutup dialog dan mengembalikan fokus. Pencarian ini mencari nama menu; pencarian pasien/pemeriksaan tetap berada di halaman masing-masing. Pintasan tidak membuka dialog kedua saat formulir sudah terbuka. Konfirmasi meninggalkan perubahan yang belum disimpan tetap berlaku.

## Pekerjaan harian

1. Buka **Pasien**, cari identitas yang sudah ada atau pilih **Pasien Baru**. Pada kondisi kosong tersedia **Tambah pasien pertama**.
2. Pilih **Catat Pemeriksaan** atau pilih tes dari empat kartu pemeriksaan: tes darah, laboratorium lainnya, radiologi, dan tes penunjang. Kartu mengikuti master pemeriksaan aktif.
3. Pada detail, gunakan **Ke bagian pemeriksaan** untuk menuju rujukan, hasil, spesimen, AI, interpretasi, atau lampiran. Perpindahan juga memindahkan fokus keyboard ke bagian yang dipilih.
4. Lengkapi hasil dan tinjau interpretasi. Ajukan verifikasi lalu finalisasi melalui tindakan yang sudah tersedia.

Dashboard menyediakan metrik yang membuka daftar terkait dan panduan alur kerja singkat. Pada ponsel, pemeriksaan terbaru ditampilkan sebagai kartu agar identitas, status dan tombol Buka dapat dibaca tanpa menggeser tabel. Tabel data pada modul lain tetap dapat digeser secara horizontal bila diperlukan.

**AI lokal** pada header dan **Kelola pedoman AI** pada dashboard membuka Master Data → Pedoman AI lokal. Panel asisten tetap muncul pada catatan yang dapat ditulis; draf memerlukan peninjauan sebelum diterapkan. Detail konfigurasi tersedia di [LOCAL_AI.md](LOCAL_AI.md).

## Filter tanggal

Filter tanggal ditampilkan langsung pada daftar pemeriksaan/laporan, daftar kerja, riwayat pasien dan jejak audit. Dropdown **Periode** menyediakan Semua tanggal, Hari ini, Kemarin, 7 hari terakhir, 30 hari terakhir, Bulan ini dan Pilih tanggal sendiri. Ringkasan di sebelah ikon kalender menunjukkan rentang yang sedang digunakan.

Periode cepat langsung memperbarui daftar. **Pilih tanggal sendiri** menampilkan dua kolom kalender dan tombol **Terapkan tanggal**; perubahan kolom belum mengubah daftar sampai tombol tersebut dipilih. Tanggal akhir harus sama atau setelah tanggal awal. Satu sisi rentang dapat dikosongkan. **Hapus tanggal** mengembalikan semua tanggal tanpa menghapus filter lain. Pergantian rentang memulai paginasi dari halaman pertama.

Pilihan cepat mengikuti tanggal kalender perangkat dan mencakup hari ini: tujuh hari terakhir dimulai enam hari sebelum hari ini. Penentuan tanggal dilakukan kembali ketika periode dipilih, termasuk setelah melewati tengah malam. Ringkasan rentang menggunakan format tanggal Indonesia; batas pencarian server yang sudah ada tetap berlaku.

Komponen bersama berada di `apps/web/src/DateRangeFilter.tsx` dan `date-range-filter.css`. Tampilan ponsel menyusun kolom tanggal serta tombol secara vertikal. Screenshot pengujian tersedia di `artifacts/date-filter/`. Sinkronisasi komponen filter baru ke Figma tertahan batas kuota MCP Starter; kode aplikasi sudah diperbarui.

## Implementasi dan verifikasi

`apps/web/src/workspace.css` menerapkan token dan tampilan bersama setelah stylesheet dasar. `App.tsx` mengatur kelompok menu/dashboard, `MenuSearch.tsx` pencarian, `Patients.tsx` kondisi kosong, `RecordDetail.tsx` dropdown bagian, dan `ui.tsx` fokus dialog serta komponen Empty. Semua akun tetap memakai satu role Administrator. Pembaruan ini tidak memerlukan migrasi atau seed pada database utama.

Pengujian pada database `mandiri_test`: 17/17 skenario Google Chrome lulus, termasuk alur pasien–hasil–verifikasi–final–revisi–PDF, master dinamis/penghapusan, AI, pencarian menu dan dropdown bagian. Audit axe, keyboard serta pemeriksaan overflow pada desktop/tablet/ponsel lulus. Lint, typecheck API/web dan build frontend lulus. Screenshot aplikasi berada di `artifacts/dashboard-{1440,768,375}.png` dan `artifacts/workspace/`.

Rancangan desktop, pasien, detail, login dan ponsel sudah ditinjau melalui screenshot Figma. Pratinjau terakhir formulir pasien tidak dapat diambil karena batas panggilan MCP paket Figma Starter; frame formulir sudah tersimpan. Alur formulir aplikasi tercakup pengujian Chrome.
