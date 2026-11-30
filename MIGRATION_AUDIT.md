# Audit Awal Migrasi Monitoring Meruya

Tanggal audit: 30 November 2026

## Source of truth yang sudah diamankan

- Frontend asli: `source/Index.html` — 6.759 baris sumber HTML, CSS, dan JavaScript; sekitar 296 KB.
- Backend asli: `legacy/MonitoringMeruya.gs` — 1.781 baris Google Apps Script.
- Frontend disalin dari file yang diunggah tanpa mengganti desain atau menghapus fitur.
- Backend asli dipertahankan sebagai arsip kerja; belum dimodifikasi untuk migrasi.

## Pemetaan komunikasi frontend ke backend

Frontend memakai helper `runServer(method, args, onSuccess, onFailure)`. Helper tersebut memanggil Google Apps Script secara eksplisit melalui `google.script.run`, bukan melalui HTTP API biasa.

Daftar method yang disediakan switch bridge frontend:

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

Pemanggilan aktif yang ditemukan di frontend meliputi dashboard, lookup kode site, lookup SKU, simpan Retur/EA, simpan Retur In/Customer Order, Datang Barang, pencocokan STO/Inbound, pembaruan STO/Manifest, serta penyelesaian Customer Order dengan nomor transaksi.

## Fitur/area aplikasi yang tampak pada source

- Dashboard dan grafik ringkasan.
- Riwayat transaksi.
- Input Retur / EA.
- Input Retur In dan Customer Order.
- Datang Barang beserta dokumentasi foto/video.
- Pencocokan No. STO dan Inbound.
- Input No. STO dan Manifest untuk Retur Out.
- Pelacakan Customer Order / status DONE TRX.
- Lookup Master Site dan Master ART/SKU.

## Ketergantungan backend yang terkonfirmasi

Backend menggunakan layanan Google Apps Script, termasuk:

- `SpreadsheetApp` untuk membaca/menulis Google Sheets.
- `DriveApp` untuk folder dan dokumentasi Datang Barang.
- `CacheService` untuk cache pencarian.
- `LockService` untuk mengunci proses tulis.
- `PropertiesService` untuk konfigurasi folder Drive.
- `Session` dan `Utilities` untuk zona waktu, format tanggal, dan utilitas.
- `HtmlService` pada `doGet()` untuk merender aplikasi sebagai Apps Script Web App.

## Temuan penting

1. Source frontend asli dan backend asli adalah dua file terpisah.
2. Frontend bergantung pada `google.script.run`. API khusus Apps Script ini tidak tersedia saat halaman dibuka dari GitHub Pages.
3. Backend tidak dapat dijalankan langsung oleh GitHub Pages karena memakai layanan server-side Google Apps Script.
4. Backend juga membutuhkan konfigurasi dan izin Google Sheets/Drive yang sudah digunakan aplikasi.
5. Fungsi backend `getArtikelSuggestions` ada di source backend, tetapi tidak termasuk daftar method pada switch bridge yang saat ini ditemukan. Perlu ditelusuri apakah fungsi tersebut dipakai melalui mekanisme lain atau merupakan fungsi yang belum tersambung.
6. Sebelum membuka akses website, mekanisme autentikasi dan pembatasan akses harus dirancang. Jangan mengekspos endpoint tulis Google Sheets/Drive secara publik tanpa kontrol akses.

## Keputusan migrasi yang aman

- Pertahankan source asli sebagai baseline.
- Jangan menimpa atau menyederhanakan fungsi yang ada.
- Migrasikan lapisan komunikasi frontend-backend secara terpisah.
- Pilih mekanisme API yang mendukung request lintas-origin, autentikasi, dan operasi baca/tulis.
- Uji seluruh operasi dan alur data terhadap spreadsheet serta folder Drive yang sebenarnya sebelum publikasi.

## Status

Audit awal dan pengamanan salinan frontend sudah dilakukan. Aplikasi belum dipublikasikan sebagai website fungsional. File `source/Index.html` adalah salinan source, bukan halaman produksi GitHub Pages.
