# Lingkup dan keputusan

Modular monolith NestJS, PostgreSQL, Prisma dan React/Vite/Tailwind. Fokus rekam medis dan laporan. Tidak mencakup billing, farmasi, stok, antrean atau klaim. Data awal DEMO; tidak ada batas klinis, diagnosis, eGFR atau interpretasi antimikroba otomatis.

Satu organisasi pencatat merupakan batas akses. Semua akun memakai peran Administrator dengan akses pasien, master, input hasil/spesimen, diagnosis, rekomendasi, verifikasi, pengguna, audit dan backup. Penugasan input dan penilai membagi pekerjaan tanpa membatasi kategori atau akses sesama akun dalam fasilitas. Akun/kata sandi dan riwayat lama dipertahankan.

Nilai rujukan dan parameter disalin pada pemilihan tes. Laporan final menyimpan snapshot utuh, termasuk identitas pasien, spesimen, referensi lampiran, fasilitas dan pengesah. Revisi membuka draf baru, alasan wajib, dan snapshot lama dipertahankan. Konflik memakai revision integer melalui transaksi. Nomor pasien/pemeriksaan dibentuk sequence PostgreSQL dan constraint unik.

Templat memakai definisi parameter JSON tervalidasi; parameter narasi, seri waktu dan mikrobiologi mendukung bentuk terstruktur. Terminologi eksternal kosong sampai konfigurasi resmi tersedia. Finalisasi sebagian diperbolehkan dengan status setiap hasil tercetak. Laporan mitra harus memiliki dokumen asli sebelum finalisasi. Pengesahan internal hanyalah verifikasi pencatatan.

Sesi opaque disimpan hash di PostgreSQL, cookie HttpOnly, same-site strict, origin dan token CSRF. Durasi 8 jam. Lampiran berada di direktori privat. Tidak ada tautan laporan publik atau analytics. Konfigurasi produksi memerlukan TLS dan klinis yang ditinjau.

Semua akun memiliki dashboard serta sepuluh menu yang sama. Submodul dipilih melalui dropdown Tampilkan; pencarian, status, kategori dan tanggal tersedia sebagai filter. Persetujuan per tes mencatat siapa yang menilai setiap hasil. Koreksi identitas pokok sebelum finalisasi memerlukan tinjauan ulang, sedangkan revisi menggunakan definisi tes yang sudah tersimpan dan konteks pasien terbaru. Snapshot final dan jejak tinjauan tidak diubah.

Grafik memakai seluruh hasil final terfilter dengan sumbu waktu sebenarnya dan tabel nilai yang dapat dibuka. Seri dipisahkan berdasarkan metode, satuan, alat, fasilitas dan konteks. Backup instalasi terenkripsi dengan snapshot database konsisten, inventaris/hash, antrean/jadwal dan task login Windows. Arsip lama dapat dikonversi tanpa menjalankan SQL atau mengubah sumber. TLS lokal siap; pemasangan kepercayaan CA memerlukan pilihan pengguna. Akses tetap localhost karena pilihan LAN belum diberikan. UAT klinis dan pembacaan screen reader manual dicatat terpisah di UAT.md.

Seluruh submodul dalam cakupan awal memiliki navigasi dan alur tersambung sebagaimana SUBMODULES.md: 39 kategori katalog, daftar kerja, kelompok laporan, master, audit/operasi, peran dan akun sendiri. Kategori baru muncul otomatis. Penerimaan/kondisi spesimen draf dapat diperbarui dengan revision, pemeriksaan penugasan/kategori dan audit; spesimen bersama di luar kewenangan tidak dapat diubah. Daftar kemungkinan pasien ganda tidak menggabungkan data. Perubahan sandi sendiri memverifikasi sandi lama dan mencabut sesi lain; hak klinis tetap sesuai peran.

Kelanjutan modul spesimen mencakup kode barcode stabil, pencarian POST terotorisasi dan label PDF. Tidak menambahkan alur pemesanan/antrean; pencarian memerlukan pemeriksaan identitas oleh petugas sebelum membuka catatan. Snapshot laporan lama tetap immutable. Ukuran label 90 × 60 mm merupakan default teknis dan memerlukan uji printer/scanner fasilitas.

Atas permintaan pengguna, dokter (`doctor`) dan perawat (`nurse`) ditambahkan sebagai peran eksplisit. Dokter mengikuti pembatasan verifikator per organisasi/kategori; perawat mengikuti penugasan input dan tidak memiliki hak verifikasi/finalisasi/diagnosis. Operator/verifier sebelumnya tetap berfungsi. User.role berupa String sehingga tidak perlu migrasi atau pemindahan akun. Perubahan peran/kategori mencabut sesi seperti sebelumnya.
