# Asisten AI lokal

Asisten Ringkasan Hasil tersedia pada detail pemeriksaan berstatus draf atau menunggu tinjauan. Pemeriksaan data, pencarian pedoman dan inferensi model dilakukan di komputer/server fasilitas. Integrasi menggunakan Ollama, tanpa OpenAI atau layanan AI eksternal.

## Menyiapkan model

Nyalakan Docker Desktop, lalu jalankan:

    npm run ai:setup

Pada Windows, penyiapan pertama mengambil komponen CPU dari rilis resmi Ollama 0.40.16 dan model qwen3:1.7b. Binary disimpan di .build-cache/ollama-native dan model di private/ai-models pada drive proyek. Komponen GPU tidak diunduh. Unduhan HTTPS memakai direktori ZIP resmi, pemeriksaan CRC komponen dan manifest hash lokal untuk pengecekan ulang cache. Koneksi internet diperlukan untuk memperoleh perangkat lunak/model; proses unduhan tidak membaca database pasien. Setelah image aplikasi terbaru dibangun, jalankan:

    docker compose -f docker-compose.yml -f docker-compose.ai.yml up -d --no-build --wait api web

Buka http://localhost:8080. Peluncur Buka-Medis-Chrome.cmd membaca penanda private/ops/ai.native untuk menyalakan runtime CPU tersembunyi pada penggunaan berikutnya. Runtime tidak dipasang sebagai layanan Windows.

Runtime mendengarkan pada 127.0.0.1:11434; API Docker menjangkaunya melalui alamat host khusus Docker Desktop. Cloud Ollama dinonaktifkan dengan OLLAMA_NO_CLOUD=1 dan backend menolak model cloud. Backend mengirim parameter hasil, peringatan dan kutipan pedoman. Nama pasien, nomor RM, identitas, alamat dan tanggal lahir tidak disertakan sebagai atribut konteks. Narasi hasil tetap dapat berisi informasi sensitif yang ditulis petugas dan diproses lokal.

Model menggunakan CPU, satu permintaan pada satu waktu, dan dilepas dari memori setelah inferensi. Kecepatan bergantung pada RAM/CPU. Model ini belum divalidasi sebagai alat diagnosis. Mengganti model memerlukan pengujian ulang. MEDIS_AI_MODEL memilih model lokal dengan tag eksplisit; jalankan ai:setup kembali setelah mengganti pilihan.

Untuk pengembangan dengan API Node di host, jalankan Ollama lokal dengan OLLAMA_NO_CLOUD=1, lalu set AI_OLLAMA_URL=http://127.0.0.1:11434 dan AI_MODEL=qwen3:1.7b pada konfigurasi server. Backend menolak endpoint publik, kredensial URL, pengalihan HTTP dan nama model cloud.

## Menambahkan pedoman

Buka Master Data → Tampilkan → Pedoman AI lokal. Isi kode, judul, versi, sumber/nomor SOP, teks dan cakupan kategori. Simpan draf, baca kembali, lalu setujui. Hanya pedoman disetujui dalam fasilitas akun yang digunakan. Cakupan kategori kosong berarti semua kategori.

Pencarian memakai BM25 lokal pada potongan teks. Istilah pemeriksaan pada judul dan isi membantu pencarian. Pedoman yang tidak cocok tidak dipaksakan sebagai sumber. Tidak ada pengambilan sumber internet saat membuat draf.

Kode+versi unik dalam fasilitas. Versi disetujui tidak dapat diubah atau dihapus; buat versi baru untuk koreksi. Persetujuan versi lebih baru mengarsipkan versi sebelumnya. Draf belum disetujui dapat dihapus. Catatan yang diterima mencantumkan kode, versi, judul dan referensi pedoman.

## Memakai asisten

1. Simpan hasil terlebih dahulu.
2. Tinjau pemeriksaan data dan pedoman. Pembandingan angka memakai nilai rujukan pada snapshot yang sudah dipilih menurut konteks pasien.
3. Pilih **Buat draf AI lokal** untuk ringkasan model, atau **Buat ringkasan terstruktur** untuk ringkasan deterministik yang tetap berfungsi tanpa model.
4. Cocokkan draf dengan hasil asli, sunting jika diperlukan, isi profesi penilai dan konfirmasikan tinjauan.
5. Simpan sebagai interpretasi. Penulis catatan adalah akun penilai dan sumber menunjukkan bantuan AI/aturan lokal.

Angka hasil, status verifikasi dan finalisasi tidak diubah otomatis. Hasil dengan pembanding, rujukan tidak tersedia, narasi, mikrobiologi dan seri waktu memerlukan penilaian manual. Hasil hilang, tidak diperiksa dan ditolak tidak dianggap normal. Peringatan spesimen, dokumen asli mitra dan notifikasi kritis berasal dari aturan aplikasi; AI tidak membuat batas kritis sendiri.

Draf berlaku 30 menit dan terikat pada akun, fasilitas, pemeriksaan dan revisi. Perubahan hasil atau pengarsipan sumber membuat draf tidak dapat disimpan; buat ulang. Memulai ulang API juga membatalkan tiket draf yang belum disimpan. Draf tidak masuk laporan sebelum penilai menyimpannya.

Audit menyimpan aksi, versi/model dan hash, tanpa prompt atau teks hasil lengkap. Draf belum disimpan tidak ditulis ke browser localStorage.

## Verifikasi dan cakupan

Skrip smoke pada aplikasi utama menerima kondisi tanpa pasien/pemeriksaan. Uji PDF/label dengan data dijalankan pada database _test; skrip utama menjelaskan ketika pemeriksaan tersebut tidak tersedia. SMOKE_REQUIRE_DEMO=1 mengaktifkan persyaratan data DEMO untuk smoke pada instalasi uji yang memang diisi fixture.

Draf model juga menyertakan ringkasan fakta dan peringatan dari server. Angka, satuan dan status hasil asli tetap terlihat meskipun uraian model terlalu singkat. Penilai tetap wajib memeriksa serta menyetujui teks sebelum penyimpanan.

Tes API memakai database _test dan server model tiruan lokal untuk memeriksa kontrak, kesalahan model, sumber palsu, minimisasi identitas, konflik versi, penguncian final, CSRF dan isolasi fasilitas. Tes Chrome memeriksa pengelolaan pedoman, ringkasan terstruktur, konfirmasi penilai dan aksesibilitas desktop/ponsel. Inferensi model nyata diuji terpisah dengan data sintetis DEMO.

OCR dokumen, prediksi/anomali terlatih dan analisis citra radiologi belum termasuk fitur ini.

Referensi: [API chat Ollama](https://docs.ollama.com/api/chat), [mode lokal/cloud](https://docs.ollama.com/faq), [model Qwen3](https://ollama.com/library/qwen3).
