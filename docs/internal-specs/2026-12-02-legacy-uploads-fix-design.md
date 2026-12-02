# Desain Perbaikan: Gambar Legacy `/wp-content/uploads/...`

Tanggal: 2026-12-02
Status: implemented dan terverifikasi 2026-12-02

## Masalah

Setelah cutover ke Astro, sebagian gambar mengembalikan 404. Contoh yang
dilaporkan: `/wp-content/uploads/2025/09/boiler-kelas-1.jpg`.

## Akar masalah

1. Frontmatter konten menyimpan URL absolut ke WordPress lama, misalnya
   `https://pusattrainingk3.com/wp-content/uploads/2025/09/boiler-kelas-1.jpg`.
2. Astro menyalin URL itu apa adanya ke HTML hasil build.
3. Deploy hanya mengirim `dist/` dan `.well-known/` ke docroot baru.
   Direktori `wp-content/` tidak ikut, sehingga semua path tersebut hilang.

Ini bukan masalah render atau hak akses. Berkas aslinya masih ada di snapshot
WordPress `public_html-wp-20261202-230919` dan di arsip backup.

## Cakupan yang terverifikasi

- 17 path `/wp-content/uploads/...` ditemukan di konten.
- 16 path masih ada di snapshot WordPress dan di arsip backup (total ~6 MB).
- 1 path, `/wp-content/uploads/2024/02/BSS-2-1024x1024.jpeg`, **tidak ada di
  server ini**. Gambar itu di-host di `betracomtraining.com`, dan URL asalnya
  sekarang juga 404 (redirect ke `/assets/uploads/...webp` yang tidak ada).
  Ini masalah eksternal, bukan akibat deploy.
- 12 dari 16 gambar yang ada benar-benar muncul di `dist/`; 4 sisanya hanya
  dirujuk konten yang belum dirender, tetapi tetap aman disalin.

## Pendekatan yang dipilih

**Salin berkas yang dirujuk ke docroot, tanpa mengubah konten.**

- Sumber: `public_html-wp-20261202-230919/wp-content/uploads/...`
- Tujuan: `public_html/wp-content/uploads/...` dengan path yang sama persis.
- Hanya 16 berkas yang dirujuk, bukan seluruh direktori uploads (1,1 GB,
  6.227 berkas). Ini menjaga ruang disk dan waktu deploy.
- Kepemilikan tetap `pusattr2:pusattr2`; mode `644` untuk berkas dan `755`
  untuk direktori.
- Tidak ada perubahan frontmatter, tidak ada URL baru, tidak ada perubahan
  perilaku halaman.

Alternatif yang tidak dipilih:

- **Ubah konten ke path lokal + simpan di repo.** Lebih bersih jangka panjang,
  tetapi menyentuh banyak berkas konten dan menunda perbaikan 404 yang sedang
  berjalan. Bisa dikerjakan terpisah nanti.
- **Symlink ke snapshot WordPress.** Paling cepat, tetapi produksi jadi
  bergantung pada direktori snapshot yang suatu saat akan dihapus.

## Integrasi dengan deploy berikutnya

`scripts/deploy-rsync.sh` bersifat lokal dan tidak dilacak Git. Skrip itu akan
diubah agar, sebelum tukar direktori:

1. menyalin `wp-content/uploads/` dari docroot yang sedang live ke
   `public_html_new/wp-content/uploads/`;
2. menetapkan kepemilikan dan mode yang sama;
3. memverifikasi bahwa direktori uploads ada di staging.

Dengan begitu, deploy berikutnya tidak mengembalikan 404 yang sama. Berkas
gambar sendiri tetap tidak masuk Git, sesuai keputusan sebelumnya bahwa aset
operasional disimpan di server.

## Verifikasi

1. Setiap URL gambar yang dirujuk dicek dari publik: harus `200`,
   `Content-Type: image/*`, dan ukuran > 0.
2. Checksum berkas di docroot baru dibandingkan dengan snapshot WordPress.
3. Halaman contoh yang memakai gambar dicek memuat `src` yang sama dan tidak
   menghasilkan 404 baru di access log.
4. `boiler-kelas-1.jpg` diverifikasi khusus karena itu contoh yang dilaporkan.

## Rollback

Tidak ada perubahan konten atau kode. Rollback cukup menghapus
`public_html/wp-content/uploads/` yang baru disalin; situs kembali ke kondisi
sebelum perbaikan tanpa memengaruhi halaman atau deployment.

## Non-goals

- Memperbaiki gambar eksternal `BSS-2-1024x1024.jpeg`.
- Memindahkan seluruh 1,1 GB uploads WordPress.
- Mengubah konten menjadi path aset lokal.
- Mengubah konfigurasi Apache/DirectAdmin.

## Hasil

- 16 berkas disalin ke `public_html/wp-content/uploads/...`; semuanya
  `pusattr2:pusattr2`, berkas `644`, direktori `755`.
- 16/16 checksum identik dengan snapshot WordPress.
- 16/16 URL publik mengembalikan `200` dengan `Content-Type: image/*`.
- `boiler-kelas-1.jpg` yang dilaporkan mengembalikan `200 image/jpeg 250673`.
- `scripts/deploy-rsync.sh` sekarang membawa `wp-content/uploads/` ke staging
  pada setiap deploy dan memverifikasinya sebelum tukar direktori.
- 404 gambar setelah perbaikan: hanya `/wp-content/uploads/2017/05/hiperkesdokter02.jpg`,
  yang tidak dirujuk oleh build saat ini (kemungkinan URL lama dari cache/bot).
- `BSS-2-1024x1024.jpeg` tetap 404 di `betracomtraining.com` (masalah eksternal).

