# Desain: Deploy Statis Astro ke Apache/DirectAdmin (pusattrainingk3.com)

Tanggal: 2026-12-02
Status: disetujui (tahapan), menunggu eksekusi deploy

## Tujuan

Menggantikan WordPress di `pusattrainingk3.com` dengan situs statis hasil
`npm run build` (Astro, output `dist/`), tanpa kehilangan data dan tanpa
mengubah kepemilikan berkas milik user `pusattr2`.

## Kondisi saat ini (terverifikasi 2026-12-02)

| Hal | Nilai |
|---|---|
| Docroot | `/home/pusattr2/public_html` → symlink ke `domains/pusattrainingk3.com/public_html` |
| Isi docroot | WordPress, 1,9 GB, 38.923 berkas, seluruhnya `pusattr2:pusattr2` |
| Database | `pusattr2_wp135`, 1,1 GB, 142 tabel, 8.807 baris `wp_posts` |
| DNS | `pusattrainingk3.com` + `www` → `103.219.248.176` (server ini) |
| Disk | 41 GB, 7,8 GB bebas |
| rsync | 3.1.3 tersedia di server |
| Node | tidak tersedia di server (cukup: build dilakukan di mesin development) |
| `dist/` | 20 MB, 340 berkas |
| Form | hanya GET (`/pencarian/`, filter jadwal) — tidak ada endpoint PHP |
| Redirect | 139 rute legacy, sumbernya `docs/LEGACY-REDIRECT-MAP.csv` |

## Batasan

1. Kepemilikan `pusattr2:pusattr2` **tidak boleh berubah** pada berkas milik user.
2. Vercel **tidak dipakai lagi**; seluruh perilaku yang dulu disediakan Vercel
   harus ada di Apache.
3. Deploy **tidak** otomatis mengikuti build. Boleh beberapa commit/build
   sebelum satu deploy. Build dan deploy adalah dua tindakan terpisah.
4. Tidak ada downtime yang direncanakan; rollback harus cepat.
5. `.well-known/` harus tetap utuh agar renew SSL Let's Encrypt tidak rusak.

## Pendekatan yang dipertimbangkan

**A. `rsync --delete` langsung ke docroot.** Paling sederhana, tetapi setiap
berkas WordPress yang tidak ada di `dist/` terhapus pada detik yang sama situs
berganti. Rollback hanya mungkin dari arsip tar (menit), dan tidak ada titik
aman di antara "WordPress" dan "Astro".

**B. Direktori rilis bernomor + symlink `current`.** Rollback paling cepat
(satu `ln -s`). Tetapi menambah lapisan yang harus dipahami DirectAdmin, dan
`public_html` sudah berupa symlink ke `domains/...`, sehingga menyusun symlink
di atas symlink memperbesar risiko salah tunjuk pada panel hosting.

**C. Rsync ke direktori baru, lalu tukar nama (dipilih).** Deploy menulis ke
`public_html_new` (direktori berbeda, tidak menyentuh situs live). Setelah
verifikasi, `public_html` lama di-*rename* menjadi `public_html-wp-<stamp>` dan
`public_html_new` menjadi `public_html`. Rename pada filesystem yang sama
berlangsung seketika dan **tidak memakan ruang disk tambahan**. Rollback =
rename balik.

Alasan C dipilih: memenuhi batasan 3 dan 4 sekaligus, tanpa menambah lapisan
symlink baru, dan WordPress lama tetap ada di disk sampai dinyatakan aman.

## Keputusan

1. **Backup** diambil lebih dulu dan diverifikasi dengan uji restore, bukan
   hanya `gzip -t`. Cakupan: docroot + database. `Maildir` (2,5 GB) dan `imap`
   (142 MB) tidak termasuk karena tidak terpengaruh deploy.
2. **Deploy adalah perintah terpisah dari build.** Skrip deploy hanya membaca
   `dist/` yang sudah ada; skrip tidak menjalankan `npm run build`.
3. **Setiap deploy mencatat identitas build** (commit SHA, waktu build, jumlah
   berkas, checksum) ke berkas manifest di luar docroot, sehingga dapat
   dijawab: "apa yang sedang live sekarang?".
4. **Redirect legacy dihasilkan, bukan ditulis tangan.** Sumber kebenaran:
   `docs/LEGACY-REDIRECT-MAP.csv`. Generator:
   `scripts/generate-htaccess-redirects.mjs`. `npm run check` gagal bila blok
   di `public/.htaccess` tidak sinkron dengan CSV.
5. **Kepemilikan dijaga pada dua sisi.** `rsync --chown=pusattr2:pusattr2
   --chmod=D755,F644`, lalu diverifikasi setelah transfer; skrip berhenti bila
   ada satu saja berkas yang tidak sesuai.
6. **`.well-known/` dikecualikan** dari `--delete` agar tidak menghapus
   challenge ACME yang sedang berjalan.
7. **Rollback WordPress** = rename dua direktori. **Rollback Astro** = deploy
   ulang `dist/` dari commit sebelumnya (20 MB, hitungan detik).

## Aturan deploy yang disepakati

1. **`main` adalah satu-satunya sumber deploy.** Commit yang dideploy harus
   sudah ada di `main`.
2. **Build dan deploy adalah dua perintah terpisah.** Boleh beberapa commit
   dan beberapa build sebelum satu deploy; yang diikat bukan frekuensi build,
   melainkan asal commit yang dideploy.
3. **Working tree harus bersih** saat build dan deploy, agar `dist/` dapat
   direproduksi persis dari commit yang tercatat.
4. **Setiap deploy dicatat** di manifest: commit SHA, branch, waktu, jumlah
   berkas, dan direktori docroot sebelumnya.
5. Pekerjaan tetap boleh memakai branch pendek; branch tersebut di-merge ke
   `main` sebelum build dan deploy.

Skrip deploy menegakkan aturan 1 dan 3 secara otomatis (menolak deploy dari
commit di luar `main` atau dari working tree kotor, kecuali di-*override*
eksplisit). Karena skrip bersifat lokal, aturan di bagian ini tetap berlaku
walau skripnya hilang.

## Alur deploy

```
[development]                          [produksi]
npm run build
  └─ dist/ (20 MB)
       └─ scripts/deploy-rsync.sh --apply
             ├─ 1. preflight: dist/ ada, index.html ada, manifest build
             ├─ 2. dry-run rsync + hitung perubahan
             ├─ 3. rsync dist/ -> public_html_new/   (--chown pusattr2:pusattr2)
             ├─ 4. verifikasi ownership & mode + jumlah berkas
             ├─ 5. curl health-check ke public_html_new/ via Host header
             ├─ 6. rename: public_html -> public_html-wp-<stamp>
             │           public_html_new -> public_html
             ├─ 7. health-check produksi (home, 3 halaman, 404, 1 redirect)
             └─ 8. tulis manifest deploy
```

Skrip default **dry-run**. Perubahan ke produksi hanya terjadi dengan `--apply`.

Catatan: skrip operasional (`deploy-rsync.sh`, `backup-production.sh`)
bersifat lokal dan **tidak dilacak Git** (lihat `.gitignore`). Dokumen ini
adalah rujukan perilakunya; bila skrip hilang, alur di atas dan bagian risiko
adalah spesifikasinya.

## Pemulihan manual

Deploy **tidak** melakukan rollback otomatis. Jika health check gagal, deploy
dibiarkan live dan skrip berhenti dengan pesan error; docroot sebelumnya tetap
tersimpan di `public_html-wp-<stamp>` untuk pemeriksaan manual.

Untuk kembali ke versi sebelumnya, tukar direktori docroot secara manual:

```bash
mv public_html public_html-astro-<stamp>
mv public_html-wp-<stamp> public_html
```
| Data hilang/rusak | restore `db-*.sql.gz` + `docroot-*.tar.gz` dari backup | menit |

## Non-goals

- Migrasi isi WordPress ke Astro (sudah dikerjakan terpisah di repo ini).
- Menyiapkan pipeline CI/CD otomatis.
- Mengubah konfigurasi Apache/DirectAdmin selain berkas `.htaccess` di docroot.
- Memindahkan email, DNS, atau layanan lain di server yang sama.

## Risiko & mitigasi

| Risiko | Mitigasi |
|---|---|
| `--delete` menghapus `.well-known/` | dikecualikan eksplisit + diverifikasi setelah deploy |
| Berkas jadi milik `root` | `--chown`/`--chmod` + verifikasi yang menggagalkan deploy |
| Situs live rusak tanpa diketahui | health-check sebelum dan sesudah tukar nama |
| Deploy tidak diketahui berasal dari commit mana | manifest berisi SHA + timestamp + checksum |
| Backup tidak bisa dipulihkan | uji restore wajib lulus sebelum deploy diizinkan |
| Disk penuh saat backup | dicek di preflight; deploy dibatalkan bila sisa < 2 GB |

## Yang diserahkan ke implementer

- Nama pasti berkas manifest dan lokasinya (usul: `/home/pusattr2/deploy-state/`).
- Daftar URL health-check (usul: `/`, `/pelatihan/`, `/jadwal/`, satu detail
  pelatihan, satu URL legacy yang di-redirect, satu URL yang harus 404).
- Format keluaran ringkasan deploy.
