# Submodul aplikasi

Semua akun memakai satu role Administrator dan sepuluh menu yang sama. Submodul dipilih melalui dropdown **Tampilkan** di area isi, tanpa deretan tab horizontal atau submenu berulang di sidebar. Filter pencarian, kelompok, kategori, tanggal dan status tetap tersedia. Akses dibatasi ke fasilitas akun. Lihat [SINGLE_ROLE.md](SINGLE_ROLE.md).

| Modul                   | Submodul dan tindakan                                                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ringkasan               | Ringkasan ruang kerja, pemeriksaan terbaru dan pintasan pencatatan                                                                                   |
| Pasien                  | Daftar pasien, riwayat pasien, kemungkinan pasien ganda; buat/sunting identitas dan buka timeline/grafik/laporan                                     |
| Pencatatan Pemeriksaan  | Semua pemeriksaan, penugasan petugas, rujukan, pengambilan/penerimaan spesimen, hasil fasilitas mitra, interpretasi/diagnosis                        |
| Hasil Laboratorium      | Semua hasil dan 23 kategori di bawah; tinjau tes/templat, catat tes kategori dan buka hasil terfilter                                                |
| Hasil Radiologi         | Semua hasil dan delapan kategori di bawah, dengan alur templat narasi/pengukuran/lampiran                                                            |
| Hasil Penunjang Lain    | Semua hasil dan delapan kategori di bawah, dengan alur pengukuran/narasi/seri/lampiran                                                               |
| Verifikasi              | Hasil menunggu verifikasi, pemberitahuan hasil kritis, interpretasi/diagnosis; persetujuan per tes dan konfirmasi pada detail hasil                  |
| Dokumen dan Laporan     | Semua laporan, draf, final, revisi, lampiran privat, laporan asli mitra, surat rujukan; detail versi dan unduhan terotorisasi                        |
| Master Data             | Tes, kategori, panel, templat, fasilitas, praktisi, aturan hasil kritis; pengelolaan master serta versi yang sudah diterapkan                        |
| Pengguna dan Pengaturan | Ikhtisar, pengguna/lingkup dan pembukaan pembatasan login, penugasan petugas input, peran/kewenangan, audit, backup/layanan lokal, akun/sesi sendiri |

Daftar kerja memakai pencarian nama/nomor melalui POST body, paginasi server, filter tanggal pemeriksaan menurut zona fasilitas dan status yang relevan. Daftar spesimen menampilkan status belum diterima, diterima dan ditolak. Tindakan Buka Pemeriksaan menuju bagian terkait; Kembali mempertahankan submodul asal. Lampiran dapat diunduh langsung melalui pemeriksaan izin server. Tindakan klinis dilakukan pada detail pemeriksaan dengan kontrol revision dan penguncian final.

Spesimen yang belum final dapat diperbarui untuk penerimaan/kondisi/penolakan/tes terkait. Perubahan membatalkan persetujuan draf dan masuk audit. Operator harus ditugaskan pada pemeriksaan. Verifikator dengan kategori terbatas tidak dapat mengubah spesimen yang juga dipakai tes di luar kewenangannya. Revisi laporan mempertahankan snapshot spesimen pada versi lama.

Submodul spesimen juga menyediakan kode barcode otomatis, pencarian melalui scanner USB/input manual, serta PDF label A4 atau 90 × 60 mm. Cetak ulang versi final memakai identitas snapshot. Lihat [SPECIMEN_LABELS.md](SPECIMEN_LABELS.md) untuk format cetak dan batas perangkat.

Kemungkinan pasien ganda menggunakan nama yang sama (tanpa membedakan huruf besar/kecil dan spasi di awal/akhir) beserta tanggal lahir, atau identitas yang sama; pencarian dibatasi organisasi. Hasil hanya merupakan daftar untuk ditinjau, tanpa penggabungan otomatis.

Audit dapat difilter menurut aksi, pengguna, sumber daya dan tanggal. Matriks peran berasal dari server. Submodul akun sendiri memungkinkan perubahan kata sandi dengan verifikasi sandi lama, minimum 12 karakter untuk sandi baru, serta pencabutan sesi lain. Sesi ini tetap aktif; token/hash sesi tidak ditampilkan. Role selalu Administrator; status aktif akun tetap dapat dikelola.

Satu role Administrator menyediakan seluruh fungsi master, pasien, hasil, spesimen, diagnosis, rekomendasi, verifikasi, pengguna, audit dan backup. Dashboard menyediakan empat kelompok pemeriksaan dari master aktif. Semua akun aktif satu fasilitas tersedia sebagai petugas input atau penilai.

Akun lokal `admin`, `admin 1` dan `admin 2` memiliki role Administrator yang sama. Kategori/submodul, tes, panel dan templat dapat dihapus dari master atau dashboard. Nama/kode ganda ditolak sesudah normalisasi. Penghapusan menghilangkan pilihan baru dan menjaga riwayat hasil/PDF final.

## Kategori laboratorium (23)

Andrologi; cairan tubuh; elektrolit dan gas darah; feses; glukosa dan metabolisme; hematologi; hemostasis; hormon; imunohematologi; imunologi dan autoimun; mikrobiologi; molekuler dan genetik; panel ginjal; panel hati; parasitologi; patologi anatomi dan sitologi; penanda inflamasi; penanda jantung; profil lipid; serologi dan antigen infeksi; toksikologi dan kadar obat; urinalisis; vitamin dan nutrisi.

## Kategori radiologi (8)

CT scan; densitometri tulang; kedokteran nuklir; MRI; mamografi; radiologi gigi; rontgen; USG dan Doppler.

## Kategori penunjang lain (8)

Endoskopi; jantung; mata; neurofisiologi; paru; pendengaran; pengukuran dasar; tidur.

Kategori tambahan dari Master Data otomatis tampil sebagai submodul pada kelompoknya. Kategori nonaktif tetap tersedia untuk meninjau riwayat, sedangkan pencatatan baru mengikuti status aktif kategori/tes. Submodul kategori menggunakan hasil dan snapshot yang sama dengan detail pemeriksaan, sehingga tidak menduplikasi data atau mengubah laporan lama.

Lingkup tetap rekam medis dan laporan sesuai spesifikasi awal. Billing, farmasi, stok, antrean dan klaim tidak ditambahkan. Katalog DEMO, rujukan/ambang, UAT klinis dan aksesibilitas manual memerlukan tinjauan sebagaimana [UAT.md](UAT.md).
