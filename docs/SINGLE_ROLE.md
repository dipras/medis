# Administrator dan filter tampilan

Semua akun menggunakan role `admin` (Administrator) dengan satu dashboard dan sepuluh menu yang sama. Seluruh akun aktif dapat mengelola pasien, master pemeriksaan, spesimen, hasil, diagnosis, rekomendasi tindakan, verifikasi/finalisasi, audit, pengguna dan backup dalam fasilitasnya.

Migrasi `20261009170000_single_role` menyatukan semua role tanpa menghapus akun, kata sandi, status aktif, pasien, penugasan, penilai atau penulis laporan. Audit menyimpan role sebelumnya. Sesi lama dicabut sehingga pengguna perlu masuk kembali. Constraint database dan validasi API hanya menerima `admin`; akun baru menggunakan role tersebut secara otomatis.

Petugas input dan petugas penilai dipilih dari akun aktif dalam fasilitas yang sama. Penugasan menentukan penerima notifikasi pekerjaan. Semua Administrator dapat mengerjakan pemeriksaan dalam fasilitasnya; kategori lama pada akun tidak membatasi akses lagi.

Pengamanan yang tetap berlaku: autentikasi, CSRF, pemisahan fasilitas, revisi untuk konflik penyuntingan, validasi spesimen/hasil, lampiran asli hasil mitra, konfirmasi hasil kritis, penguncian saat tinjauan dan laporan final. Koreksi laporan final harus melalui revisi yang menyimpan versi sebelumnya. Audit dan identitas penulis dipertahankan.

Gunakan dropdown **Tampilkan** di atas isi halaman untuk memilih submodul, kategori atau kelompok laporan. Deretan tab horizontal dan submenu berulang di sidebar sudah dihapus. Pencarian, tanggal, status dan kategori tetap tersedia pada daftar. Contoh alamat: `#/reports/letters`, `#/master/categories`, `#/settings/users`.

Untuk lokal, buka http://localhost:8080 di Google Chrome. Akun lokal yang sudah dibuat tetap dapat digunakan dengan nama pengguna dan kata sandi sebelumnya.

Pengujian migrasi dan alur menggunakan database terpisah `_test`. Akun uji dengan nama lama seperti `DEMO.doctor` dan `DEMO.nurse` tetap merupakan identitas berbeda, tetapi role keduanya adalah Administrator.
