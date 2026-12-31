const HEADER_ALIASES = {
  nomorPendaftaran: ['no pendaftaran', 'nomor pendaftaran', 'no daftar', 'nomor daftar'],
  status: ['status'],
  jenisDokumen: ['jenis dokumen', 'jenis dokumen bc', 'dokumen bc', 'bc'],
  tanggal: ['due date', 'tanggal', 'tanggal dokumen', 'tanggal pendaftaran'],
  notes: ['notes', 'note', 'catatan', 'keterangan'],
  nomorPengajuan: ['nomor pengajuan', 'no pengajuan', 'nomor aju', 'no aju'],
  pengirim: ['asal nama pengirim', 'asal', 'nama pengirim', 'pengirim', 'pengusaha tpb pengirim', 'pengusaha tpb'],
  penerima: ['tujuan nama penerima', 'tujuan', 'nama penerima', 'penerima', 'penerima barang'],
  inputDate: ['input date', 'tanggal input'],
  valuta: ['valuta', 'mata uang'],
  kurs: ['kurs', 'ndpbm'],
  invoice: ['invoice', 'no invoice', 'nomor invoice'],
  packingList: ['packing list', 'no packing list', 'nomor packing list'],
  kontrak: ['kontrak', 'no kontrak', 'nomor kontrak'],
  awb: ['awb', 'no awb', 'nomor awb'],
  persetujuanTlddp: [
    'persetujuan menerima subkontrak dari tlddp',
    'persetujuan tlddp',
    'persetujuan subkontrak tlddp',
  ],
  fileName: ['file asal', 'nama file'],
};

const ALIAS_TO_FIELD = new Map(
  Object.entries(HEADER_ALIASES).flatMap(([field, aliases]) => aliases.map((alias) => [alias, field])),
);

const STATUSES = ['Not started', 'In progress', 'Blocked', 'Completed'];
const BC_TYPES = ['BC 2.3', 'BC 2.5', 'BC 2.6.1', 'BC 2.6.2', 'BC 2.7', 'BC 3.0', 'BC 4.0', 'BC 4.1'];
const MONTHS = {
  januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6,
  juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, agu: 8, agt: 8, sep: 9, okt: 10, nov: 11, des: 12,
};

export function normalizeHeader(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function cleanText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10);
  return String(value).trim();
}

function iso(year, month, day) {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return '';
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return '';
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseImportDate(value, dateOrder = 'DMY') {
  if (value === null || value === undefined || value === '') return '';
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? '' : iso(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 20000 && value < 100000) {
    // Excel serial date (1900 date system, including its leap-year bug offset).
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return iso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }

  const text = cleanText(value);
  if (!text) return '';
  let match = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T].*)?$/);
  if (match) return iso(match[1], match[2], match[3]);
  match = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s.*)?$/);
  if (match) {
    const year = match[3].length === 2 ? `20${match[3]}` : match[3];
    return dateOrder === 'MDY'
      ? iso(year, match[1], match[2])
      : iso(year, match[2], match[1]);
  }
  match = text.toLowerCase().match(/^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/);
  if (match && MONTHS[match[2]]) return iso(match[3], MONTHS[match[2]], match[1]);
  return '';
}

function normalizeStatus(value) {
  const text = cleanText(value);
  if (!text) return '';
  return STATUSES.find((status) => status.toLowerCase() === text.toLowerCase()) || '';
}

function normalizeJenis(value) {
  const text = cleanText(value).toUpperCase().replace(/\s+/g, ' ');
  if (!text) return '';
  const match = text.match(/^(?:BC\s*)?(2\.6\.1|2\.6\.2|2\.3|2\.5|2\.7|3\.0|4\.0|4\.1)$/);
  if (!match) return '';
  const normalized = `BC ${match[1]}`;
  return BC_TYPES.includes(normalized) ? normalized : '';
}

function normalizeKurs(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  const text = cleanText(value).replace(/[^0-9.,-]/g, '');
  if (!text) return '';
  const normalized = text.includes(',') && text.includes('.')
    ? text.replaceAll('.', '').replace(',', '.')
    : text.replace(',', '.');
  const number = Number(normalized);
  return Number.isFinite(number) ? number : '';
}

function detectDateOrder(rows, header, field) {
  const columns = field === 'tanggal' || field === 'inputDate'
    ? ['tanggal', 'inputDate'].map((name) => header.fields.indexOf(name)).filter((index) => index >= 0)
    : [header.fields.indexOf(field)].filter((index) => index >= 0);
  if (!columns.length) return 'DMY';
  let firstOver12 = false;
  let secondOver12 = false;
  for (let rowIndex = header.rowIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    for (const column of columns) {
    const match = cleanText(rows[rowIndex]?.[column]).match(/^(\d{1,2})[-\/](\d{1,2})[-\/]\d{2,4}/);
    if (!match) continue;
    if (Number(match[1]) > 12) firstOver12 = true;
    if (Number(match[2]) > 12) secondOver12 = true;
    }
  }
  // Google Sheets formatted values may be M/D/YYYY. Only switch when the
  // column itself proves it; otherwise keep Indonesian D/M/YYYY.
  return secondOver12 && !firstOver12 ? 'MDY' : 'DMY';
}

function findHeader(rows) {
  let best = null;
  const limit = Math.min(rows.length, 15);
  for (let rowIndex = 0; rowIndex < limit; rowIndex += 1) {
    const fields = (rows[rowIndex] || []).map((cell) => ALIAS_TO_FIELD.get(normalizeHeader(cell)) || '');
    const score = new Set(fields.filter(Boolean)).size;
    if (!best || score > best.score) best = { rowIndex, fields, score };
  }
  return best?.score >= 3 ? best : null;
}

function blankRecord(fileName, idFactory) {
  return {
    id: idFactory(),
    fileName,
    jenisDokumen: '',
    nomorPengajuan: '',
    nomorPendaftaran: '',
    tanggal: '',
    status: '',
    notes: '',
    pengirim: '',
    penerima: '',
    valuta: '',
    kurs: '',
    invoice: '',
    packingList: '',
    kontrak: '',
    awb: '',
    persetujuanTlddp: '',
    dokumenLain: [],
    inputDate: '',
    warnings: [],
    unreadFields: [],
    isScanned: false,
  };
}

export function parseImportRows(rows, fileName = '', idFactory = () => crypto.randomUUID()) {
  const header = findHeader(rows || []);
  if (!header) {
    throw new Error('Header IT Inventory tidak ditemukan. Pastikan file memakai header No Pendaftaran, Status, Jenis Dokumen, dan seterusnya.');
  }

  const records = [];
  let skippedEmpty = 0;
  const tanggalOrder = detectDateOrder(rows, header, 'tanggal');
  const inputDateOrder = detectDateOrder(rows, header, 'inputDate');
  for (let rowIndex = header.rowIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    const values = {};
    header.fields.forEach((field, columnIndex) => {
      if (field && values[field] === undefined) values[field] = row[columnIndex];
    });
    const hasData = Object.values(values).some((value) => cleanText(value) !== '');
    if (!hasData) {
      skippedEmpty += 1;
      continue;
    }

    const record = blankRecord(cleanText(values.fileName) || fileName, idFactory);
    record.nomorPendaftaran = cleanText(values.nomorPendaftaran);
    record.status = normalizeStatus(values.status);
    record.jenisDokumen = normalizeJenis(values.jenisDokumen);
    record.tanggal = parseImportDate(values.tanggal, tanggalOrder);
    record.notes = cleanText(values.notes);
    record.nomorPengajuan = cleanText(values.nomorPengajuan);
    record.pengirim = cleanText(values.pengirim);
    record.penerima = cleanText(values.penerima);
    record.inputDate = parseImportDate(values.inputDate, inputDateOrder);
    record.valuta = cleanText(values.valuta).toUpperCase();
    record.kurs = normalizeKurs(values.kurs);
    record.invoice = cleanText(values.invoice);
    record.packingList = cleanText(values.packingList);
    record.kontrak = cleanText(values.kontrak);
    record.awb = cleanText(values.awb);
    record.persetujuanTlddp = cleanText(values.persetujuanTlddp);
    records.push(record);
  }

  return { records, skippedEmpty, headerRow: header.rowIndex + 1 };
}

function supportingKey(nomorPengajuan, jenisDokumen, nomorPendaftaran) {
  if (nomorPengajuan) return `aju:${nomorPengajuan}`;
  if (jenisDokumen && nomorPendaftaran) return `daftar:${jenisDokumen}|${nomorPendaftaran}`;
  return '';
}

export function attachSupportingRows(records, rows) {
  if (!rows?.length) return records;
  const header = findHeader(rows);
  if (!header) return records;
  const byKey = new Map();
  records.forEach((record) => {
    const key = supportingKey(record.nomorPengajuan, record.jenisDokumen, record.nomorPendaftaran);
    if (key && !byKey.has(key)) byKey.set(key, record);
    const fallback = supportingKey('', record.jenisDokumen, record.nomorPendaftaran);
    if (fallback && !byKey.has(fallback)) byKey.set(fallback, record);
  });

  const labels = (rows[header.rowIndex] || []).map(normalizeHeader);
  const jenisIndex = labels.findIndex((label) => label === 'jenis dokumen pelengkap');
  const nomorIndex = labels.findIndex((label) => label === 'nomor');
  const tanggalIndex = labels.findIndex((label) => label === 'tanggal');
  if (jenisIndex < 0 || nomorIndex < 0) return records;

  for (let rowIndex = header.rowIndex + 1; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] || [];
    const values = {};
    header.fields.forEach((field, columnIndex) => {
      if (field && values[field] === undefined) values[field] = row[columnIndex];
    });
    const key = supportingKey(
      cleanText(values.nomorPengajuan),
      normalizeJenis(values.jenisDokumen),
      cleanText(values.nomorPendaftaran),
    ) || supportingKey('', normalizeJenis(values.jenisDokumen), cleanText(values.nomorPendaftaran));
    const record = byKey.get(key);
    const jenis = cleanText(row[jenisIndex]).toUpperCase();
    const nomor = cleanText(row[nomorIndex]);
    if (!record || !jenis || !nomor) continue;
    const tanggal = tanggalIndex >= 0 ? parseImportDate(row[tanggalIndex], detectDateOrder(rows, header, 'tanggal')) : '';
    if (!record.dokumenLain.some((doc) => doc.jenis === jenis && doc.nomor === nomor)) {
      record.dokumenLain.push({ jenis, nomor, tanggal });
    }
  }
  return records;
}

export function duplicateKey(record) {
  return supportingKey(record?.nomorPengajuan, record?.jenisDokumen, record?.nomorPendaftaran);
}

export function findDuplicate(record, existing) {
  return existing.find((candidate) => candidate.id !== record.id && (
    (record.nomorPengajuan && candidate.nomorPengajuan === record.nomorPengajuan) ||
    (record.nomorPendaftaran && candidate.nomorPendaftaran === record.nomorPendaftaran &&
      record.jenisDokumen && candidate.jenisDokumen === record.jenisDokumen)
  ));
}

export function summarizeImport(records, existing) {
  const seen = [...existing];
  let duplicates = 0;
  records.forEach((record) => {
    if (findDuplicate(record, seen)) duplicates += 1;
    seen.push(record);
  });
  return {
    total: records.length,
    duplicates,
    fresh: records.length - duplicates,
  };
}
