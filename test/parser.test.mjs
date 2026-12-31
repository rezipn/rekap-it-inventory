import assert from 'node:assert/strict';
import { parseCeisaText } from '../src/parser.js';

function pages(lines) {
  return [{ pageNo: 1, lines, text: lines.join('\n') }];
}

const base = parseCeisaText(pages([
  'BC 4.0',
  'Nomor Pengajuan : 000040ABC12320260101000001',
  'Nomor Pendaftaran : 123456',
  'Tanggal : 01-01-2026',
  '2. Nama : PT CONTOH PENGIRIM 6. Nama : PT CONTOH PENERIMA',
  '1 INVOICE INV-001 01-01-2026',
  '2 PACKING LIST PL-001 01-01-2026',
  '3 AWB 123-45678901 01-01-2026',
  '1 - Pos Tarif/HS : 61091000 - 10.0000 - 0.00',
  '- Kode Barang : KAOS-01 PCE (PIECE)',
  '- 1,500,000.00',
  '- T-SHIRT, Merk: -, Tipe: -, Ukuran: -, Spesifikasi lain: -',
  '- 5.0000',
  '- Kategori Brg: 1',
  '- 0.1000',
]), 'contoh-sintetis.pdf');
assert.equal(base.jenisDokumen, 'BC 4.0');
assert.equal(base.nomorPendaftaran, '123456');
assert.equal(base.pengirim, 'PT CONTOH PENGIRIM');
assert.equal(base.penerima, 'PT CONTOH PENERIMA');
assert.equal(base.invoice, 'INV-001');
assert.equal(base.awb, '123-45678901');
assert.deepEqual(Object.keys(base.barang[0]).sort(), ['beratBersih', 'harga', 'jumlah', 'satuan', 'volume']);
assert.equal(base.barang[0].jumlah, 10);
assert.equal(base.barang[0].harga, 1500000);

// Split labels/values, spaced BC code, Indonesian date, valuta/kurs and
// supporting documents split across lines.
const split = parseCeisaText(pages([
  'PEMBERITAHUAN PEMASUKAN BARANG IMPOR KE TEMPAT PENIMBUNAN BERIKAT',
  'BC 2 . 3',
  'Nomor Pengajuan :',
  '000023ABC12320260102000002',
  'Nomor Pendaftaran',
  '654321',
  'Tanggal Pendaftaran : 2 Januari 2026',
  'PEMASOK',
  '1. Nama : SUPPLIER CONTOH LTD',
  'PENGUSAHA TPB',
  '2. Nama : PT CONTOH TPB',
  'Valuta : USD',
  'Kurs : 16.250,50',
  '1 INVOICE',
  'INV/SPLIT/001 02-01-2026',
  '2 PACKING LIST PL-SPLIT-001',
  '02-01-2026',
  '3 KONTRAK KTR-001 01-12-2025',
  '1 - Uraian Barang : CONTOH',
  'Jumlah : 25',
  'Satuan : KG',
  'Harga : USD 2,500.00',
]), 'split.pdf');
assert.equal(split.jenisDokumen, 'BC 2.3');
assert.equal(split.nomorPengajuan, '000023ABC12320260102000002');
assert.equal(split.nomorPendaftaran, '654321');
assert.equal(split.tanggal, '2026-01-02');
assert.equal(split.pengirim, 'SUPPLIER CONTOH LTD');
assert.equal(split.penerima, 'PT CONTOH TPB');
assert.equal(split.valuta, 'USD');
assert.equal(split.kurs, 16250.5);
assert.equal(split.invoice, 'INV/SPLIT/001');
assert.equal(split.packingList, 'PL-SPLIT-001');
assert.equal(split.barang[0].jumlah, 25);
assert.equal(split.barang[0].satuan, 'KG');
assert.equal(split.barang[0].harga, 2500);

// Every supported BC title/code is detected without defaulting.
for (const type of ['2.3', '2.5', '2.6.1', '2.6.2', '2.7', '3.0', '4.0', '4.1']) {
  const result = parseCeisaText(pages([
    `BC ${type}`,
    'Nomor Pengajuan : 999999ABC12320260101000001',
    'Nomor Pendaftaran : 111111',
    'Tanggal : 01-01-2026',
    'Dokumen contoh dengan teks cukup panjang untuk bukan scan dan field inti terbaca.',
  ]), `bc-${type}.pdf`);
  assert.equal(result.jenisDokumen, `BC ${type}`);
}

const unknown = parseCeisaText(pages([
  'Dokumen tanpa kode BC dan tanpa nomor yang dapat dikenali oleh parser.',
  'Baris tambahan agar teks cukup panjang dan tidak dianggap hasil scan.',
]), 'tidak-dikenal.pdf');
assert.equal(unknown.jenisDokumen, '');
assert.ok(unknown.unreadFields.includes('Jenis dokumen'));
assert.match(unknown.warnings[0], /tidak-dikenal\.pdf/);
assert.match(unknown.diagnostic.text, /Field tidak terbaca/);

const scanned = parseCeisaText(pages(['']), 'scan.pdf');
assert.equal(scanned.isScanned, true);
assert.match(scanned.warnings[0], /OCR/);
assert.equal(scanned.jenisDokumen, '');

console.log('Parser test PASS');

import * as XLSX from 'xlsx';
import { createWorkbook, exportRows } from '../src/exporter.js';
const wb = createWorkbook(XLSX, [base]);
assert.deepEqual(wb.SheetNames, ['Rekap', 'Ringkasan Jumlah', 'Dokumen Pelengkap']);
const rekap = XLSX.utils.sheet_to_json(wb.Sheets.Rekap);
const detail = XLSX.utils.sheet_to_json(wb.Sheets['Ringkasan Jumlah']);
assert.equal(rekap[0]['No Pendaftaran'], '123456');
assert.equal(rekap[0]['Jumlah & Jenis Satuan'], '10 PCE (PIECE)');
assert.equal(detail[0].Jumlah, 10);
assert.equal(detail[0]['Jenis Satuan'], 'PCE (PIECE)');
assert.equal(detail[0].Harga, 1500000);
assert.ok(!JSON.stringify(exportRows([base])).match(/T-SHIRT|KAOS-01|Nama Barang|Kode Barang/));
assert.ok(!JSON.stringify(detail).match(/T-SHIRT|KAOS-01|Nama Barang|Kode Barang/));
console.log('Excel export test PASS');
