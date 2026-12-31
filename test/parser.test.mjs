import assert from 'node:assert/strict';
import { parseCeisaText } from '../src/parser.js';

const pages = [{
  pageNo: 1,
  lines: [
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
  ],
  text: '',
}];
pages[0].text = pages[0].lines.join('\n');
const result = parseCeisaText(pages, 'contoh-sintetis.pdf');
assert.equal(result.jenisDokumen, 'BC 4.0');
assert.equal(result.nomorPendaftaran, '123456');
assert.equal(result.pengirim, 'PT CONTOH PENGIRIM');
assert.equal(result.penerima, 'PT CONTOH PENERIMA');
assert.equal(result.invoice, 'INV-001');
assert.equal(result.awb, '123-45678901');
assert.equal(result.barang[0].nama, 'T-SHIRT');
assert.equal(result.barang[0].jumlah, 10);
assert.equal(result.barang[0].harga, 1500000);
console.log('Parser test PASS');

import * as XLSX from 'xlsx';
import { createWorkbook } from '../src/exporter.js';
const wb = createWorkbook(XLSX, [result]);
assert.deepEqual(wb.SheetNames, ['Rekap', 'Detail Barang', 'Dokumen Pelengkap']);
const rekap = XLSX.utils.sheet_to_json(wb.Sheets.Rekap);
const detail = XLSX.utils.sheet_to_json(wb.Sheets['Detail Barang']);
assert.equal(rekap[0]['No Pendaftaran'], '123456');
assert.equal(detail[0]['Nama Barang'], 'T-SHIRT');
assert.equal(detail[0].Harga, 1500000);
console.log('Excel export test PASS');
