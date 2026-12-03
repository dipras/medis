# API rekam medis

Swagger lokal: http://localhost:3000/api/docs. JSON OpenAPI: /api/docs-json. Skema runtime Zod merupakan sumber validasi. Semua data contoh harus DEMO.

POST /api/auth/login menerima username/password. Respons memberikan csrf dan pengguna tanpa passwordHash. Cookie session HttpOnly digunakan untuk semua endpoint; token csrf disimpan hanya di memori browser. Semua POST/PATCH/DELETE wajib header Origin sesuai APP_ORIGIN dan X-CSRF-Token. Logout mencabut sesi.

Pencarian pasien: POST /api/patients/search dengan q, page (mulai 1), limit (maksimal 100). Pencarian pemeriksaan: POST /api/records/search dengan q, status, patientId, group (laboratory/radiology/other), categoryId, testId, from, to, referralType dan performerId. Filter opsional assignment=mine memakai ID akun sesi, bukan ID pengguna dari klien; reviewState=unreviewed/approved/returned memilih tes dalam lingkup yang sama dengan filter kategori. Kedua filter juga berlaku pada pencarian daftar kerja. Penyaringan dilakukan sebelum hitungan dan paginasi; jumlah tes pada hasil daftar mengikuti lingkup kategori. Pencarian identitas memakai body sehingga nama atau identitas tidak masuk URL.

GET /api/summary mengembalikan patients, draft, pending dan final untuk fasilitas akun. Pending menghitung pending_review; final mencakup final dan amended. Draf mencakup pemeriksaan yang dikembalikan. Angka merupakan seluruh data fasilitas, bukan total harian atau penugasan pribadi.

Pendaftaran: POST /patients/duplicates memeriksa kemungkinan ganda; POST /patients menyimpan pasien dan mengembalikan peringatan. Nomor pasien dibuat database. PATCH /patients/:id memerlukan revision.

Master pemeriksaan: POST/PATCH /catalog/categories, /catalog/tests, /catalog/templates dan /catalog/panels memerlukan `catalog.examinations.write`, tersedia pada seluruh akun Administrator. GET /catalog menyediakan master untuk pengguna yang terautentikasi. Tes memuat kategori, parameter/bentuk hasil, jenis spesimen dan templat opsional; perubahan tes/panel memakai versi dan menyimpan riwayat. Perubahan master tidak mengubah snapshot pemeriksaan yang sudah dibuat. Penonaktifan tes/kategori menolak pencatatan baru. Pengelolaan fasilitas/praktisi memerlukan `catalog.write`; aturan kritis memerlukan `critical.approve`. Keduanya tersedia pada peran tunggal admin.

DELETE /catalog/categories/:id, /catalog/tests/:id, /catalog/templates/:id dan /catalog/panels/:id memakai izin master yang sama. Body `{version?}` dapat memeriksa versi tes/templat/panel sebelum hapus. Master disembunyikan dari GET /catalog dan tidak dapat diaktifkan kembali. Hapus kategori menghapus pilihan tes anak; panel yang mengandung tes terhapus dinonaktifkan dengan versi baru. Arsip katalog, hasil dan snapshot laporan tetap tersimpan. Nama dan kode unik per jenis master setelah trim, pelipatan kapitalisasi, dan penyatuan spasi; konflik menghasilkan 409, termasuk pembuatan bersamaan. Nama/kode master terhapus boleh dipakai kembali. Transaksi katalog dan pembuatan snapshot pemeriksaan diserialisasi agar tes terhapus tidak masuk pemeriksaan baru.

POST /records menerima `reviewerId?` untuk petugas penilai yang aktif dalam organisasi yang sama. PATCH /records/:id/doctor mempertahankan alamat API lama; memerlukan `result.enter`, status draf, serta body `{revision,reviewerId,reason}`. Perubahan memeriksa revisi dan mencatat audit `DOCTOR_ASSIGNED`. Petugas pilihan diperiksa kembali saat submit dan menerima notifikasi kiriman. Penugasan membantu pembagian pekerjaan; seluruh Administrator fasilitas tetap dapat mengakses pemeriksaan. GET /staff menyediakan seluruh akun aktif satu fasilitas.

Catatan: POST /records menerima patientId, examinedAt (ISO dengan zona), assignedToId, referral, referenceContext?, clinicalInfo?, testIds dan panelIds. Setiap tes dideduplikasi. Referral memisahkan type, senderOrganizationId, unit, practitionerId, letterNumber, letterDate, reason, complaint dan diagnosis. PATCH /records/:id/referral untuk draf.

Hasil: PATCH /records/:id/results/:resultId menerima revision, values, source, performerId dan metadata eksternal bila source=external. Setiap values memiliki key dan state (unavailable, not_tested, rejected, available). Nilai tersedia memiliki number+comparator, text, serial [{time,value,comparator}], atau microbiology [{organism,antimicrobial,mic?,diameter?,unit,interpretation,standard,standardVersion}] sesuai parameter. Nilai tidak tersedia tidak boleh berisi nilai angka/narasi. Penanda abnormal dicatat petugas, terpisah dari aturan kritis.

POST /records/:id/specimens mencatat label, type, site?, collectedAt, receivedAt?, collector, condition, rejected, rejectionReason?, resultIds dan revision. Spesimen hanya boleh dihubungkan ke tes yang menerima jenisnya.

POST /records/:id/notes menerima revision, kind=interpretation/diagnosis/recommendation, text, profession dan source. Identitas penulis dan waktu berasal dari server. Semua Administrator memiliki diagnosis.write dan recommendation.write; catatan dapat dibuat saat draf/tinjauan, tetapi laporan final tetap terkunci.

POST /records/:id/actions/:action dengan revision dan reason jika diperlukan. Transisi: draft→submit→pending_review; pending_review→return→draft; pending_review→finalize→final/amended; final/amended→amend→draft; draft/pending_review→cancel→cancelled. Seluruh tes divalidasi dan memperoleh persetujuan saat finalisasi. Hasil final terkunci; revisi memerlukan alasan. Konflik revision menghasilkan 409.

GET /records/:id/reports/:version memberikan snapshot final. GET /records/:id/pdf?version=N mengekspor versi tersebut; tanpa versi menggunakan final terakhir atau draf ber-watermark. GET /history/:patientId menerima filter tanggal, testId, categoryId, group, referralType dan performerId. Series hanya menggabungkan parameter dengan kode, satuan dan metode identik; pembanding selain = dikecualikan dari grafik.

Lampiran: POST /records/:id/attachments multipart berisi file, revision, purpose=support/external_original/referral dan resultId bila terkait tes. Maksimal 10 MB; PDF, PNG, JPEG, WAV dan DICOM dengan signature berkas yang sesuai. Nama penyimpanan acak, privat. GET /records/:id/attachments/:attachmentId memeriksa akses dan selalu mengirim attachment/no-store. Semua Administrator dalam fasilitas yang sama dapat mengakses lampiran. Laporan asli mitra harus terkait hasil eksternal untuk finalisasi.

Katalog: GET /catalog; POST /catalog/categories, tests, panels, templates, organizations, practitioners. PATCH master tes menambah versi dan menyimpan CatalogVersion; parameter dan nilai rujukan laporan lama tidak berubah. Kategori, panel, tes dan templat dapat dinonaktifkan. Kode terminologi eksternal bersifat opsional dan harus berasal dari sumber resmi.

Aturan kritis: POST /catalog/critical-rules membuat aturan nonaktif; POST /catalog/critical-rules/:id/approve mengaktifkan aturan oleh Administrator dalam fasilitasnya. Aturan dievaluasi hanya bila criticalContext hasil sama persis dengan konteks aturan, satuan/metode cocok, nilai tersedia numerik dan pembanding =. POST /records/:id/critical/:notificationId mencatat penerima, metode, waktu pemberitahuan dan konfirmasi. Semua notifikasi harus terkonfirmasi sebelum finalisasi.

GET /staff hanya mengembalikan petugas aktif satu organisasi. GET/POST/PATCH /users untuk Administrator. Role hanya admin; role/categories opsional pada provisioning dan default admin/[]; kategori historis tidak membatasi akses. Perubahan akun mencabut sesi lama. GET /audit untuk Administrator dalam organisasi. GET /health hanya mengembalikan status koneksi.

Status error: 400 input/aturan bisnis tidak valid; 401 sesi tidak aktif; 403 hak akses/CSRF; 404 objek tidak ada dalam lingkup; 409 konflik versi/nomor unik; 413 berkas terlalu besar. Respons error tidak menampilkan query database, stack trace atau isi medis.

## Perluasan modul

Parameter menerima references[] (reference tunggal lama tetap diterima), berisi kind/low/high/text, ageMin/ageMax bilangan bulat, ageUnit=years/months/weeks/days, ageMaxExclusive, sex, method, instrument, context dan priority. Usia memakai satuan kalender lengkap; kondisi dan aturan terpilih disimpan dalam snapshot. Aturan cocok dengan prioritas tertinggi dipilih; prioritas sama yang bertumpang tindih menghasilkan 400. Filter from/to memakai hari fasilitas, default Asia/Jakarta.

POST /records/:id/results/:resultId/review menerima revision, outcome=approved/returned dan comment (wajib untuk returned). Semua Administrator fasilitas memiliki akses hasil, catatan, lampiran, laporan historis, PDF dan grafik. Catatan klinis dapat menerima resultId. Pengembalian tes membuka draf dan membatalkan persetujuan. Finalisasi memvalidasi seluruh tes sebelum menyetujuinya. Jejak ResultReview immutable. Perubahan identitas pokok pasien memperbarui rujukan draf, membatalkan persetujuan dan menghasilkan konflik untuk editor yang memakai revision lama; laporan final tetap immutable.

PATCH /catalog/panels/:id menerima name, active, version dan testIds; arsip PanelVersion immutable. PATCH tes menerima version yang dikirim UI untuk mendeteksi penyuntingan bersamaan. PATCH /catalog/organizations/:id dan /catalog/practitioners/:id memperbarui master. POST /catalog/critical-rules/:id/disable menonaktifkan aturan dalam fasilitas Administrator.

GET /history/:patientId mengembalikan items sesuai page/limit dan series dari seluruh pemeriksaan final pada filter yang sama. Nilai dengan pembanding selain = atau metode/satuan belum diketahui tidak digrafikkan. Metode, satuan, alat, fasilitas pelaksana dan konteks berbeda mendapat seri terpisah; tidak ada konversi nilai.

GET /operations menampilkan konfigurasi jadwal, heartbeat pekerja, riwayat backup dan kesiapan pemindai untuk Administrator. POST /operations/schedule menerima enabled dan intervalHours (1–168). POST /operations/backup mengantrekan backup instalasi; tidak memberikan berkas/kunci/data medis melalui API. Unggahan dipindai sebelum disimpan; layanan pemindai gagal menghasilkan 503.

## Submodul daftar kerja dan akun

POST /worklists/:kind/search, dengan kind referrals, specimens, partners, critical, documents atau notes. Body memakai filter /records/search ditambah state all/pending/completed/rejected (rejected khusus spesimen), purpose referral/external_original/support untuk dokumen, serta noteKind interpretation/diagnosis untuk catatan. Paginasi dan count dilakukan setelah filter fasilitas dan filter yang dipilih. Rujukan menerima izin metadata atau medis; daftar lain memerlukan medical.read. Snapshot mentah, storageKey, hash berkas dan token tidak dikembalikan. Seluruh izin tersebut tersedia pada peran admin.

PATCH /records/:id/specimens/:specimenId memakai body Specimen yang sama dengan POST, termasuk revision dan resultIds. Semua Administrator fasilitas dapat menyunting spesimen pada draf. Nilai opsional yang dikosongkan dihapus; perubahan membatalkan persetujuan draf, menaikkan revision dan diaudit.

POST /patients/duplicate-search memakai q/page/limit. Hanya identitas pasien dalam organisasi yang sama; nama/tanggal lahir sama atau identitas sama menjadi kandidat, tanpa penggabungan otomatis.

GET /roles mengembalikan peran dan hak dasar dari server untuk pengguna terautentikasi. GET /auth/sessions menampilkan expiresAt/current dari sesi sendiri, tanpa ID/token/hash. POST /auth/sessions/revoke-other mencabut sesi lain milik pengguna dan mempertahankan sesi saat ini. POST /auth/password menerima currentPassword serta newPassword minimal 12 karakter; verifikasi sandi lama wajib, transaksi menolak perubahan bersamaan dan mencabut sesi lain.

User.role hanya menerima admin. Kategori historis disimpan tetapi tidak membatasi akses. GET /staff menyertakan seluruh Administrator aktif satu organisasi; POST /records menerima assignedToId untuk salah satunya. Skema OpenAPI pengguna mengikuti peran tunggal server. Migrasi mencatat penyatuan peran pada audit, mempertahankan akun/kata sandi dan mencabut sesi lama.

GET /audit menerima filter action, userId, resourceId, from/to serta page/limit. Filter tanggal memakai zona fasilitas; lingkup organisasi tetap diberlakukan. Audit tetap menyimpan metadata, tanpa isi hasil medis atau kata sandi.

## Barcode dan label spesimen

POST /specimens/lookup menerima body strict `{ "barcode": "SP-10000001" }`. Input dipangkas di awal/akhir dan harus berupa kode SP diikuti bilangan positif. Memerlukan medical.read; organisasi difilter sebelum mengembalikan spesimen dan ringkasan identitas pasien. Objek tidak ditemukan atau di luar fasilitas menghasilkan 404. Data tes/hasil lengkap tidak dikembalikan. Header Origin/CSRF tetap wajib; barcode tidak dikirim melalui URL.

GET /records/:id/specimens/:specimenId/label-data?version=N mengembalikan data label yang telah diperiksa hak aksesnya. GET /records/:id/specimens/:specimenId/label?version=N&format=a4&copies=1 menghasilkan PDF privat; format a4/thermal, copies 1–10, ukuran label 90 × 60 mm. Tanpa version memakai snapshot final terbaru atau draf. Kode stabil untuk snapshot lama ditambahkan dari spesimen yang sama tanpa mengubah snapshot. Ekspor/pencarian diaudit. Tidak ada pembaruan otomatis setelah barcode ditemukan.
