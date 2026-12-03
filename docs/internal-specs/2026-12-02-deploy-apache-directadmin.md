# Spesifikasi Deployment Apache & DirectAdmin

## Alur Deploy
1. Build `dist/` secara lokal.
2. Sync ke folder staging di server.
3. Tukar direktori docroot (rename `public_html`).
4. Jalankan health check.

## Pemulihan Manual
Deploy tidak melakukan rollback otomatis. Jika health check gagal, deploy dibiarkan live dan docroot sebelumnya tetap tersimpan di `public_html-wp-<stamp>`. Untuk kembali ke versi sebelumnya, tukar direktori docroot secara manual.
