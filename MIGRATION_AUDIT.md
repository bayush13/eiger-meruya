# Audit Migrasi Monitoring Meruya

Tanggal pembaruan: 30 November 2026

## Source of truth

- `source/Index.html`: snapshot frontend asli, 6.759 baris HTML/CSS/JavaScript.
- `index.html`: frontend asli dengan bridge transport ganda (Apps Script lama dan HTTP API untuk GitHub Pages).
- `legacy/MonitoringMeruya.gs`: backend Google Apps Script asli, 1.781 baris.
- `deployment/MonitoringMeruyaApi.gs`: adapter HTTP baru; memanggil fungsi backend lama melalui allowlist tanpa mengganti logika bisnis.
- `cloudflare/worker.js`: API gateway untuk memeriksa PIN dan meneruskan request ke Apps Script.
- `config.js`: konfigurasi URL Worker untuk frontend; saat ini masih placeholder.

## Pemanggilan backend yang dipertahankan

Frontend bridge mempertahankan method berikut:

1. `getDashboardData`
2. `getSiteData`
3. `getArtikelData`
4. `addRecord`
5. `addCustomerOrder`
6. `addReturIn`
7. `saveDatangBarang`
8. `findStoInboundCandidates`
9. `getPendingStoInboundAllSites`
10. `getPendingStoInboundBySite`
11. `updateStoInboundForSelected`
12. `getPendingReturOutStoManifest`
13. `updateReturOutStoManifestForSelected`
14. `getCustomerOrderTransactionsBySite`
15. `saveCustomerOrderTransactions`

Adapter juga menyediakan `getArtikelSuggestions` yang tersedia di backend asli, walaupun tidak ditemukan pemanggilan melalui bridge frontend saat audit.

## Area fitur yang ditemukan pada source

- Dashboard dan grafik ringkasan.
- Riwayat transaksi.
- Input Retur / EA.
- Input Retur In dan Customer Order.
- Datang Barang beserta dokumentasi foto/video.
- Pencocokan No. STO dan Inbound.
- Input No. STO dan Manifest untuk Retur Out.
- Pelacakan Customer Order / status DONE TRX.
- Lookup Master Site dan Master ART/SKU.
- Import Retur EA dari Excel.

## Ketergantungan backend

Backend memakai `SpreadsheetApp`, `DriveApp`, `CacheService`, `LockService`, `PropertiesService`, `Session`, `Utilities`, dan `HtmlService`.

Google Apps Script dan Spreadsheet dikonfirmasi pengguna masih aktif. Karena itu database dan logika bisnis backend dipertahankan di Apps Script; tidak dilakukan migrasi data.

## Perubahan yang sudah disiapkan di repository

- Source frontend asli diamankan pada `source/Index.html`.
- Root `index.html` menggunakan bridge yang tetap mendukung `google.script.run` bila dijalankan dari Apps Script, dan menggunakan fetch ke Worker saat dijalankan di GitHub Pages.
- Adapter Apps Script menambahkan `doPost` dan dispatcher dengan allowlist method.
- Worker memeriksa PIN dan Origin, lalu meneruskan request ke Apps Script.
- GitHub Pages workflow ditambahkan pada `.github/workflows/pages.yml`.
- `.nojekyll` ditambahkan.

## Yang belum dilakukan / belum diverifikasi

1. Adapter `deployment/MonitoringMeruyaApi.gs` belum ditempelkan ke project Apps Script aktif.
2. Script Property `MONITORING_API_SECRET` belum dibuat.
3. Apps Script Web App belum di-deploy ulang sebagai endpoint API.
4. Cloudflare Worker belum dibuat/deploy dan secret/variables belum diisi.
5. `config.js` masih berisi `SET_WORKER_URL_HERE`.
6. GitHub Pages belum dikonfirmasi aktif.
7. Belum ada pengujian baca/tulis terhadap spreadsheet atau unggah file ke Drive dari frontend GitHub Pages.

## Urutan aktivasi

Ikuti `deployment/API_DEPLOYMENT.md`. Jangan gunakan website untuk transaksi operasional sebelum endpoint, PIN, akses, dan seluruh tes fungsional lolos.

## Prinsip migrasi

Tidak menghapus atau mengganti fitur aplikasi. Perubahan dilakukan pada lapisan komunikasi saja. Semua alur bisnis lama tetap berada di backend Apps Script.
