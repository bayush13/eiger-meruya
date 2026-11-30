# Monitoring Meruya — Eiger Store

Repository untuk migrasi aplikasi Monitoring Meruya.

## Status saat ini

Source asli telah diamankan:

- `source/Index.html`: frontend HTML/CSS/JavaScript asli.
- `legacy/MonitoringMeruya.gs`: backend Google Apps Script asli.

Aplikasi belum siap dipakai dari GitHub Pages. Frontend asli masih menggunakan `google.script.run`, sedangkan backend bergantung pada layanan Google Apps Script seperti SpreadsheetApp dan DriveApp.

Lihat [MIGRATION_AUDIT.md](MIGRATION_AUDIT.md) untuk hasil audit awal dan tahapan migrasi.

## Prinsip pengerjaan

Semua fitur yang sudah ada harus dipertahankan. Jangan mengganti source asli dengan mockup atau versi yang disederhanakan.
