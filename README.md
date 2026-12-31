# Rekap IT Inventory

Website rekap dokumen BC/CEISA untuk kebutuhan IT Inventory.

## Fitur

- Upload satu atau banyak PDF BC 2.3, 2.5, 2.6.1, 2.6.2, 2.7, 3.0, 4.0, dan 4.1.
- PDF dibaca langsung di browser; file dan isi dokumen tidak dikirim ke server.
- Ekstraksi nomor pengajuan, nomor pendaftaran, tanggal, pengirim/Pengusaha TPB, penerima, valuta, detail barang, harga, Invoice, Packing List, Kontrak, AWB, Persetujuan Menerima Subkontrak dari TLDDP, dan dokumen pelengkap lain.
- Hasil baca dapat diperiksa dan diedit sebelum disimpan.
- Peringatan duplikat berdasarkan nomor pengajuan atau jenis dokumen + nomor pendaftaran.
- Rekap tersimpan lokal di browser, dilengkapi pencarian, filter, detail, edit, dan hapus.
- Export Excel dengan sheet `Rekap`, `Detail Barang`, dan `Dokumen Pelengkap`.
- Export CSV untuk sheet rekap.

## Privasi

Rekap hanya tersimpan di `localStorage` browser/perangkat yang digunakan. Export Excel secara berkala untuk backup. Menghapus data browser dapat menghapus rekap lokal.

## Menjalankan lokal

```bash
npm install
npm run dev
```

## Verifikasi

```bash
npm test
npm run build
```
