# Monitoring Meruya — Eiger Store

Repository migrasi aplikasi Monitoring Meruya dengan prinsip **mempertahankan seluruh fitur yang sudah ada**.

## Source asli

- `index.html`: frontend asli HTML/CSS/JavaScript, dengan bridge yang mendukung Apps Script lama maupun API Worker untuk GitHub Pages.
- `source/Index.html`: snapshot frontend asli sebelum perubahan bridge.
- `legacy/MonitoringMeruya.gs`: backend Google Apps Script asli.
- `deployment/MonitoringMeruyaApi.gs`: adapter HTTP baru untuk memanggil fungsi backend lama tanpa mengganti logika bisnis.
- `cloudflare/worker.js`: API gateway untuk menghubungkan GitHub Pages dengan Apps Script secara aman.

## Status migrasi

Frontend sudah disalin ke root repository dan disiapkan untuk GitHub Pages. Namun website belum siap digunakan operasional sampai konfigurasi Apps Script dan Cloudflare Worker dilakukan serta seluruh tes berhasil.

Ikuti [panduan deployment API](deployment/API_DEPLOYMENT.md) dan [audit migrasi](MIGRATION_AUDIT.md).

## Fitur yang dipertahankan

Seluruh halaman, form, tabel, filter, grafik, perhitungan, validasi, dan alur simpan dari source asli dipertahankan. Bridge hanya mengubah jalur komunikasi backend untuk mode GitHub Pages; saat dibuka melalui Apps Script, bridge lama tetap didukung.

## Keamanan

Jangan commit API secret, Worker PIN, deployment URL privat, atau kredensial. Simpan secret di Apps Script Script Properties dan Cloudflare Worker Secrets/Variables.
