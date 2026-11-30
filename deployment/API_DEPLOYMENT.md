# Deployment API — Monitoring Meruya

## Tujuan

File ini menyiapkan penghubung untuk frontend GitHub Pages tanpa memindahkan database dan logika bisnis dari Google Apps Script.

## 1. Tambahkan adapter ke Apps Script

1. Buka project Apps Script yang selama ini menjalankan Monitoring Meruya.
2. Buat file baru bernama `MonitoringMeruyaApi.gs`.
3. Salin isi `MonitoringMeruyaApi.gs` dari folder ini.
4. Jangan menghapus atau mengganti file backend lama.
5. Buka **Project Settings → Script Properties** dan tambahkan:
   - Property: `MONITORING_API_SECRET`
   - Value: string acak panjang minimal 32 karakter. Jangan masukkan nilainya ke GitHub.
6. Jalankan `testMonitoringApiConfiguration` dari editor Apps Script dan berikan izin bila diminta.

## 2. Deploy Apps Script sebagai Web App

1. Klik **Deploy → New deployment → Web app**.
2. Execute as: **Me**.
3. Who has access: **Anyone**. Endpoint ini tetap dilindungi secret server-to-server; akses pengguna akan dibatasi lagi oleh PIN di Worker.
4. Deploy dan salin URL yang berakhiran `/exec`.
5. Simpan URL tersebut untuk konfigurasi Worker.

Jangan bagikan URL deployment beserta secret API secara publik.

## 3. Pasang Cloudflare Worker

1. Buat Worker baru di akun Cloudflare.
2. Salin kode dari `cloudflare/worker.js`.
3. Atur Worker variables/secrets:
   - `GAS_WEB_APP_URL`: URL Web App Apps Script berakhiran `/exec`.
   - `GAS_API_SECRET`: nilai yang sama dengan `MONITORING_API_SECRET` di Apps Script.
   - `APP_ACCESS_PIN`: PIN/password kuat untuk staf yang berhak memakai aplikasi.
   - `ALLOWED_ORIGIN`: `https://bayush13.github.io`.
4. Deploy Worker dan catat URL endpoint-nya.

Worker memeriksa Origin dan PIN, lalu meneruskan hanya daftar method yang diizinkan ke Apps Script. Secret Apps Script tidak pernah dikirim ke browser.

## 4. Status integrasi frontend

Frontend asli memakai `google.script.run`. Perlu mengganti transport di helper `runServer` ke HTTP Worker, sambil mempertahankan daftar method dan seluruh callback UI. Jangan aktifkan GitHub Pages untuk penggunaan operasional sebelum endpoint Worker, autentikasi, dan seluruh alur uji berhasil.

## 5. Pengujian wajib

- Konfigurasi secret Apps Script.
- Endpoint Worker tanpa PIN harus ditolak.
- PIN salah harus ditolak.
- PIN benar + `getDashboardData` harus mengembalikan dashboard.
- Lookup Site dan SKU.
- Simpan Retur/EA, Retur In/Customer Order, dan Datang Barang.
- Pencocokan STO/Inbound.
- Update STO/Manifest.
- Selesaikan Customer Order.
- Pastikan data masuk ke sheet yang benar dan dokumentasi Datang Barang masuk ke folder Drive yang benar.

## Catatan keamanan

Apps Script Web App harus dapat menerima request dari Worker, sehingga akses deployment disetel Anyone. Jangan gunakan endpoint ini tanpa secret acak di Script Properties dan PIN di Worker. Gunakan PIN yang kuat dan bagikan hanya kepada staf berwenang. Untuk perlindungan tingkat organisasi, tambahkan Cloudflare Access di depan Worker.
