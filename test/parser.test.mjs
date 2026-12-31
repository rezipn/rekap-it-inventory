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
  'Harga penyerahan (Rp) : 1,500,000.00',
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
assert.equal('barang' in base, false);
assert.equal('totalHarga' in base, false);
assert.equal(base.valuta, 'IDR');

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
assert.equal('barang' in split, false);
assert.equal('totalHarga' in split, false);
assert.ok(!split.unreadFields.some((f) => /jumlah|satuan|harga/i.test(f)));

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
assert.deepEqual(wb.SheetNames, ['Rekap', 'Dokumen Pelengkap']);
const rekap = XLSX.utils.sheet_to_json(wb.Sheets.Rekap);
assert.equal(rekap[0]['No Pendaftaran'], '123456');
assert.equal(rekap[0].Invoice, 'INV-001');
const exported = JSON.stringify(exportRows([base]));
assert.ok(!exported.match(/T-SHIRT|KAOS-01|Nama Barang|Kode Barang/));
assert.ok(!exported.match(/Jumlah|Satuan|Harga|Berat|Volume/i));
console.log('Excel export test PASS');

import { attachSupportingRows, parseImportRows, summarizeImport } from '../src/importer.js';
let importId = 0;
const imported = parseImportRows([
  ['No Pendaftaran', 'Status', 'Jenis Dokumen', 'Due date', 'Notes', 'Nomor Pengajuan', 'Asal (Nama Pengirim)', 'Tujuan (Nama Penerima)', 'Input Date'],
  ['001234', '', '2.3', '02/01/2026', '', '000023CONTOH', 'PT CONTOH ASAL', '', ''],
  ['', '', '', '', '', '', '', '', ''],
  ['654321', 'Completed', 'BC 4.1', '2026-01-03', 'Catatan contoh', '000041CONTOH', '', 'PT CONTOH TUJUAN', '04-01-2026'],
], 'it-inventory.xlsx', () => `import-${++importId}`);
assert.equal(imported.records.length, 2);
assert.equal(imported.skippedEmpty, 1);
assert.equal(imported.records[0].nomorPendaftaran, '001234');
assert.equal(imported.records[0].status, '');
assert.equal(imported.records[0].jenisDokumen, 'BC 2.3');
assert.equal(imported.records[0].tanggal, '2026-01-02');
assert.equal(imported.records[0].penerima, '');
assert.equal(imported.records[0].inputDate, '');
assert.equal(imported.records[0].valuta, '');
assert.equal(imported.records[0].kurs, '');
assert.equal(imported.records[1].status, 'Completed');
assert.equal(imported.records[1].inputDate, '2026-01-04');

const ownExport = parseImportRows([
  ['No Pendaftaran', 'Status', 'Jenis Dokumen', 'Due date', 'Notes', 'Nomor Pengajuan', 'Asal (Nama Pengirim)', 'Tujuan (Nama Penerima)', 'Input Date', 'Valuta', 'Kurs', 'Invoice', 'Packing List', 'Kontrak', 'AWB', 'Persetujuan Menerima Subkontrak dari TLDDP'],
  ['111111', 'In progress', 'BC 3.0', '2026-02-01', '', '000030CONTOH', 'PT ASAL', 'PT TUJUAN', '', '', '', 'INV-1', '', '', '', ''],
], 'export-sendiri.xlsx', () => `import-${++importId}`);
assert.equal(ownExport.records[0].invoice, 'INV-1');
assert.equal(ownExport.records[0].valuta, '');
assert.equal(ownExport.records[0].kurs, '');
assert.equal(ownExport.records[0].awb, '');

attachSupportingRows(ownExport.records, [
  ['Jenis Dokumen BC', 'No Pendaftaran', 'Nomor Pengajuan', 'Jenis Dokumen Pelengkap', 'Nomor', 'Tanggal'],
  ['BC 3.0', '111111', '000030CONTOH', 'INVOICE', 'INV-1', '01/02/2026'],
]);
assert.deepEqual(ownExport.records[0].dokumenLain, [{ jenis: 'INVOICE', nomor: 'INV-1', tanggal: '2026-02-01' }]);

const summary = summarizeImport(imported.records, [
  { id: 'lama', nomorPengajuan: '000023CONTOH', jenisDokumen: 'BC 2.3', nomorPendaftaran: '001234' },
]);
assert.deepEqual(summary, { total: 2, duplicates: 1, fresh: 1 });
console.log('Import Excel/CSV test PASS');

const sheetDates = parseImportRows([
  ['No Pendaftaran', 'Status', 'Jenis Dokumen', 'Due date', 'Notes', 'Nomor Pengajuan', 'Asal (Nama Pengirim)', 'Tujuan (Nama Penerima)', 'Input Date'],
  ['222222', '', 'BC 4.0', '12/31/2026', '', '', '', '', '1/2/2026'],
], 'google-sheet.xlsx', () => `import-${++importId}`);
assert.equal(sheetDates.records[0].tanggal, '2026-12-31');
assert.equal(sheetDates.records[0].inputDate, '2026-01-02');
assert.equal(sheetDates.records[0].status, '');
console.log('Import date-order test PASS');
