# Spesifikasi Deployment Apache & DirectAdmin

## Alur Deploy
1. Build `dist/` secara lokal.
2. Sync ke folder staging di server.
3. Tukar direktori docroot (rename `public_html`).
4. Jalankan health check.

## Rollback
Gunakan `scripts/deploy-rollback.sh <STAMP> --apply` untuk mengembalikan ke versi sebelumnya.
