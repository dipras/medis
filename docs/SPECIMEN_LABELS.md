# Label dan pencarian barcode spesimen

Kode `SP-…` dibuat otomatis oleh sequence PostgreSQL, unik untuk setiap spesimen, dan tidak dapat ditimpa. Nomor/label yang diisi petugas tetap tersedia; perubahan label tidak mengubah barcode. Migrasi keenam memberi barcode pada spesimen yang sudah ada tanpa menulis ulang snapshot laporan final.

Masuk menggunakan akun Administrator. Buka **Pencatatan Pemeriksaan**, lalu pilih **Pengambilan dan penerimaan spesimen** melalui dropdown **Tampilkan**. Kolom **Pindai atau masukkan barcode spesimen** menerima scanner USB yang bertindak sebagai keyboard dan mengirim Enter, atau input manual. Hasil menampilkan identitas pasien dan spesimen sebelum petugas memilih **Buka pemeriksaan spesimen**. Pencarian tidak mengubah kondisi, penerimaan, atau hasil secara otomatis.

Tombol **Cetak label** tersedia pada daftar kerja dan detail spesimen. Dialog mengambil identitas/metadata dari server dan memungkinkan 1–10 salinan. PDF menyediakan kartu label 90 × 60 mm pada A4, atau halaman 90 × 60 mm untuk printer label. Buka PDF, pilih ukuran sebenarnya / skala 100%, lalu cetak memakai pengaturan kertas printer yang sesuai. Nama pasien yang sangat panjang memakai ukuran font lebih kecil dan dapat diberi elipsis; nomor RM serta tanggal lahir tetap ditampilkan. PDF memakai font Latin yang sama dengan laporan.

Label memuat fasilitas, identitas pasien, nomor RM, tanggal lahir/jenis kelamin, nomor pemeriksaan, jenis dan label spesimen, waktu pengambilan, status, barcode Code 128, dan kode teks. Barcode hanya mengandung kode spesimen. Identitas tetap dicetak pada label agar petugas bisa mencocokkan pasien. Label ditandai DRAF, SALINAN VERSI, SPESIMEN DITOLAK, atau DIBATALKAN sesuai data yang dicetak.

Pada versi final, cetak ulang menggunakan snapshot laporan yang dipilih; tanpa versi memakai final terbaru. Draf revisi memakai keadaan draf saat ini. Barcode untuk laporan yang dibuat sebelum migrasi diambil sebagai metadata tambahan dari spesimen yang sama, sementara JSON/identitas/label lama tetap utuh. Salinan historis tidak boleh dipakai sebagai bukti penerimaan spesimen baru.

API memerlukan `medical.read` dan organisasi yang sama. Seluruh akun Administrator memiliki izin tersebut. Pencarian memakai POST body, unduhan privat memakai `no-store`, dan kegiatan tercatat sebagai `SPECIMEN_BARCODE_LOOKUP` / `SPECIMEN_LABEL_EXPORT` tanpa menyimpan isi medis dalam audit.

Pembuatan barcode berjalan lokal menggunakan [bwip-js](https://github.com/metafloor/bwip-js) 4.11.4. Pengujian membaca kembali barcode memakai [ZXing](https://github.com/zxing-js/library) 0.23.0 sebagai decoder terpisah khusus pengujian. Tidak ada pengiriman data ke layanan barcode eksternal atau permintaan kamera. Printer/scanner fisik fasilitas masih memerlukan uji DEMO pada perangkat sebenarnya; scanner kamera dan integrasi analyzer belum dibuat.
