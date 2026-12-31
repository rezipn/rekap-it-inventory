const BC_TYPES = ['2.6.1', '2.6.2', '2.3', '2.5', '2.7', '3.0', '4.0', '4.1'];
const SUPPORTING_TYPES = [
  'PERSETUJUAN MENERIMA SUBKONTRAK DARI TLDDP',
  'PERSETUJUAN SUBKONTRAK DARI TLDDP',
  'CERTIFICATE OF ORIGIN',
  'SURAT KEPUTUSAN/PERSETUJUAN',
  'SURAT KEPUTUSAN',
  'BILL OF LADING',
  'AIR WAYBILL',
  'PACKING LIST',
  'FAKTUR PAJAK',
  'SURAT JALAN',
  'PURCHASE ORDER',
  'INVOICE',
  'KONTRAK',
  'CONTRACT',
  'AWB',
  'B/L',
  'COO',
  'PO',
  ...BC_TYPES.map((t) => `BC ${t}`),
];
const MONTHS = {
  januari: '01', jan: '01', februari: '02', feb: '02', maret: '03', mar: '03',
  april: '04', apr: '04', mei: '05', juni: '06', jun: '06', juli: '07', jul: '07',
  agustus: '08', agu: '08', agt: '08', september: '09', sep: '09', oktober: '10',
  okt: '10', november: '11', nov: '11', desember: '12', des: '12',
};
const DATE_RE = String.raw`(?:\d{1,2}[-/.]\d{1,2}[-/.]\d{4}|\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s+(?:Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember|Jan|Feb|Mar|Apr|Jun|Jul|Agu|Agt|Sep|Okt|Nov|Des)\s+\d{4})`;

export function parseNumber(value) {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return value;
  let s = String(value).trim().replace(/\s/g, '').replace(/^\((.*)\)$/, '-$1');
  if (!s || s === '-') return 0;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot && /,\d{1,4}$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    s = s.replace(/,/g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

export function toISODate(value) {
  if (!value) return '';
  const s = String(value).trim();
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (m && MONTHS[m[2].toLowerCase()]) {
    return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

export function normalizeText(value = '') {
  return String(value)
    .normalize('NFKC')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[‐‑‒–—]/g, '-')
    .replace(/\bBC\s*([234])\s*\.\s*([0-9])(?:\s*\.\s*([0-9]))?\b/gi,
      (_, a, b, c) => `BC ${a}.${b}${c ? `.${c}` : ''}`)
    .replace(/\s*:\s*/g, ' : ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

function clean(value = '') {
  return normalizeText(value)
    .replace(/\s+/g, ' ')
    .replace(/^[:\-–\s]+|[:\-–\s]+$/g, '')
    .trim();
}

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const m = text.match(pattern);
    if (m?.[1]) return clean(m[1]);
  }
  return '';
}

function labelValue(lines, labels, stopLabels = []) {
  const labelRe = new RegExp(`^(?:\\d{1,2}\\s*[.)]\\s*)?(?:${labels.join('|')})\\b\\s*(?::|-)?\\s*(.*)$`, 'i');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(labelRe);
    if (!m) continue;
    let value = clean(m[1]);
    // A value in the next column may have been merged after another label.
    value = value.split(/\s+(?:\d{1,2}\s*[.)]\s*)?(?:NPWP|NITKU|Alamat|Tanggal|Nomor|Nama|Valuta|Kurs)\s*:/i)[0];
    if (value && !/^(?:-|tgl\.?)$/i.test(value)) return clean(value);
    for (let j = i + 1; j < Math.min(lines.length, i + 4); j++) {
      const next = clean(lines[j]);
      if (!next) continue;
      if (stopLabels.some((label) => new RegExp(`^(?:\\d+\\s*[.)]\\s*)?${label}\\b`, 'i').test(next))) break;
      if (/^(?:\d{1,2}\s*[.)]\s*)?(?:NPWP|NITKU|Alamat|Tanggal|Nomor|Nama|Valuta|Kurs)\s*:/i.test(next)) break;
      return next.replace(/^[:\-]\s*/, '');
    }
  }
  return '';
}

function detectJenis(fullText, nomorPengajuan) {
  const firstPages = fullText.split('\n').slice(0, 80).join('\n');
  const standalone = firstPages.match(/(?:^|\n)\s*(BC\s*(?:2\.6\.1|2\.6\.2|2\.3|2\.5|2\.7|3\.0|4\.0|4\.1))\s*(?:\n|$)/i);
  if (standalone) return clean(standalone[1]).toUpperCase();
  const titleRules = [
    ['BC 2.6.1', /PENGELUARAN\s+SEMENTARA|SUBKONTRAK.*KELUAR|DIKELUARKAN.*SUBKONTRAK/i],
    ['BC 2.6.2', /PEMASUKAN\s+KEMBALI.*SUBKONTRAK|PENGEMBALIAN.*SUBKONTRAK/i],
    ['BC 2.3', /PEMASUKAN\s+BARANG\s+IMPOR|PEMBERITAHUAN\s+PEMASUKAN.*(?:TPB|KAWASAN BERIKAT)|IMPOR.*TEMPAT PENIMBUNAN BERIKAT/i],
    ['BC 2.5', /PENGELUARAN\s+BARANG\s+IMPOR.*(?:TLDDP|DALAM DAERAH|UNTUK DIPAKAI)|PENGELUARAN.*TPB.*TLDDP/i],
    ['BC 2.7', /(?:PENGELUARAN|PEMASUKAN)\s+BARANG.*(?:TPB LAIN|TEMPAT PENIMBUNAN BERIKAT LAIN|ANTAR.*TPB)/i],
    ['BC 3.0', /PEMBERITAHUAN\s+EKSPOR\s+BARANG|PEMBERITAHUAN\s+EKSPOR\b/i],
    ['BC 4.1', /PENGELUARAN\s+KEMBALI\s+BARANG\s+ASAL\s+TEMPAT\s+LAIN\s+DALAM\s+DAERAH/i],
    ['BC 4.0', /PEMASUKAN\s+BARANG\s+ASAL\s+TEMPAT\s+LAIN\s+DALAM\s+DAERAH/i],
  ];
  for (const [type, pattern] of titleRules) if (pattern.test(firstPages)) return type;
  const any = firstPages.match(/\b(BC\s*(?:2\.6\.1|2\.6\.2|2\.3|2\.5|2\.7|3\.0|4\.0|4\.1))\b/i);
  if (any) return clean(any[1]).toUpperCase();
  const prefix = String(nomorPengajuan || '').replace(/\D/g, '').slice(0, 6);
  return {
    '000023': 'BC 2.3', '000025': 'BC 2.5', '000261': 'BC 2.6.1',
    '000262': 'BC 2.6.2', '000027': 'BC 2.7', '000030': 'BC 3.0',
    '000040': 'BC 4.0', '000041': 'BC 4.1',
  }[prefix] || '';
}

function parseParties(lines, fullText) {
  const named = [];
  for (const line of lines) {
    const regex = /(?:^|\s)(\d{1,2})\s*[.)]\s*Nama\s*:\s*(.*?)(?=\s+\d{1,2}\s*[.)]\s*Nama\s*:|$)/gi;
    let m;
    while ((m = regex.exec(line))) {
      const name = clean(m[2].split(/\s+\d{1,2}\s*[.)]\s*(?:Alamat|NPWP|NITKU|No izin)\b/i)[0]);
      if (name && !/^(PEJABAT|PENGUSAHA)$/i.test(name)) named.push({ no: Number(m[1]), name });
    }
  }
  const unique = [];
  for (const p of named) if (!unique.some((x) => x.no === p.no)) unique.push(p);
  unique.sort((a, b) => a.no - b.no);

  const sectionName = (headings) => {
    for (let i = 0; i < lines.length; i++) {
      if (!headings.some((h) => new RegExp(`\\b${h}\\b`, 'i').test(lines[i]))) continue;
      for (let j = i; j < Math.min(lines.length, i + 8); j++) {
        const m = lines[j].match(/(?:^|\s)(?:\d{1,2}\s*[.)]\s*)?Nama\s*:\s*(.+)$/i);
        if (m) {
          const name = clean(m[1].split(/\s+\d{1,2}\s*[.)]\s*Nama\s*:/i)[0]);
          if (name) return name;
        }
      }
    }
    return '';
  };
  const inline = (labels) => clean(labelValue(lines, labels)
    .split(/\s+(?:NPWP|NITKU|Alamat)\s*:/i)[0]);

  let pengirim = sectionName(['PENGUSAHA TPB', 'PENGIRIM BARANG', 'PENGIRIM', 'EKSPORTIR', 'PEMASOK', 'SUPPLIER', 'PENJUAL'])
    || inline(['Pengusaha TPB', 'Pengirim Barang', 'Pengirim', 'Eksportir', 'Pemasok', 'Supplier', 'Penjual', 'Importir'])
    || unique[0]?.name || '';
  let penerima = sectionName(['PENERIMA BARANG', 'PENERIMA', 'PEMBELI', 'IMPORTIR'])
    || inline(['Penerima Barang', 'Penerima', 'Pembeli'])
    || unique.find((p) => p.name !== pengirim)?.name || '';
  // In BC 2.3 the TPB company is the receiver/importer and the foreign
  // supplier is sender; section/inline labels above take precedence. Numbered
  // names are only a fallback and preserve printed order.
  if (!penerima && unique.length > 1) penerima = unique[1].name;
  if (pengirim === penerima) penerima = unique.find((p) => p.name !== pengirim)?.name || '';
  return { pengirim: clean(pengirim), penerima: clean(penerima) };
}

function supportingType(raw) {
  const type = clean(raw).toUpperCase().replace(/\s+/g, ' ');
  return SUPPORTING_TYPES.find((t) => type === t || type.startsWith(`${t} `) || type.endsWith(` ${t}`)) || '';
}

function parseSupportingDocs(pages, fullText, lines) {
  const docs = [];
  const add = (jenis, nomor, tanggal = '') => {
    jenis = supportingType(jenis) || clean(jenis).toUpperCase();
    nomor = clean(nomor)
      .replace(/\s+Tgl\.?.*$/i, '')
      .replace(/\s+\d{1,2}\s*[.)]\s+.*$/, '')
      .replace(/^[:\-]\s*/, '');
    if (!jenis || !nomor || nomor === '-' || /^tgl\.?$/i.test(nomor)) return;
    const key = `${jenis}|${nomor}`;
    const existing = docs.find((d) => `${d.jenis}|${d.nomor}` === key);
    if (existing) {
      if (!existing.tanggal && tanggal) existing.tanggal = toISODate(tanggal);
    } else {
      docs.push({ jenis, nomor, tanggal: toISODate(tanggal) });
    }
  };

  // Table rows, including a type/number/date split over adjacent lines.
  for (let i = 0; i < lines.length; i++) {
    const joined = [lines[i], lines[i + 1], lines[i + 2]].filter(Boolean).join(' ');
    const row = joined.match(new RegExp(`^\\d+\\s+(.+?)\\s+(\\S+(?:/\\S+)*)\\s+(${DATE_RE})(?:\\s|$)`, 'i'));
    if (row) {
      const known = supportingType(row[1]);
      if (known) add(known, row[2], row[3]);
    }
    const typeOnly = lines[i].match(/^\d+\s+(.+)$/);
    if (typeOnly && supportingType(typeOnly[1])) {
      const next = [lines[i + 1], lines[i + 2]].filter(Boolean).join(' ');
      const m = next.match(new RegExp(`^(\\S+(?:/\\S+)*)\\s+(${DATE_RE})`, 'i'));
      if (m) add(typeOnly[1], m[1], m[2]);
    }
  }

  const flat = fullText.replace(/\n/g, ' ');
  const labelPatterns = [
    ['INVOICE', new RegExp(`(?:^|\\s)(?:\\d+\\s*[.)]\\s*)?(?:Invoice|Faktur Komersial)\\s*:\\s*(.+?)(?:\\s+Tgl\\.?\\s*(${DATE_RE}))?(?=\\s+\\d+\\s*[.)]\\s+[A-Z]|$)`, 'i')],
    ['PACKING LIST', new RegExp(`(?:^|\\s)(?:\\d+\\s*[.)]\\s*)?Packing List\\s*:\\s*(.+?)(?:\\s+Tgl\\.?\\s*(${DATE_RE}))?(?=\\s+\\d+\\s*[.)]\\s+[A-Z]|$)`, 'i')],
    ['KONTRAK', new RegExp(`(?:^|\\s)(?:\\d+\\s*[.)]\\s*)?(?:Kontrak|Contract)\\s*:\\s*(.+?)(?:\\s+Tgl\\.?\\s*(${DATE_RE}))?(?=\\s+\\d+\\s*[.)]\\s+[A-Z]|$)`, 'i')],
    ['AWB', new RegExp(`(?:^|\\s)(?:\\d+\\s*[.)]\\s*)?(?:AWB|Air Waybill|MAWB|HAWB)\\s*(?:No\\.?|Nomor)?\\s*:\\s*(.+?)(?:\\s+Tgl\\.?\\s*(${DATE_RE}))?(?=\\s+\\d+\\s*[.)]\\s+[A-Z]|$)`, 'i')],
    ['PERSETUJUAN MENERIMA SUBKONTRAK DARI TLDDP', new RegExp(`PERSETUJUAN (?:MENERIMA )?SUBKONTRAK DARI TLDDP\\s*:?\\s*(\\S+)\\s+(${DATE_RE})`, 'i')],
  ];
  for (const [jenis, pattern] of labelPatterns) {
    const m = flat.match(pattern);
    if (m) add(jenis, m[1], m[2] || '');
  }
  const awbBare = flat.match(/\bAWB\s*(?:No\.?|Nomor)?\s*:?\s*(\d{3}-\d{8})\b/i);
  if (awbBare) add('AWB', awbBare[1]);

  for (let i = docs.length - 1; i >= 0; i--) {
    if (docs.some((d, j) => j !== i && d.jenis === docs[i].jenis
      && d.nomor.startsWith(docs[i].nomor) && d.nomor.length > docs[i].nomor.length)) {
      docs.splice(i, 1);
    }
  }
  const byType = (types) => docs
    .filter((d) => types.includes(d.jenis))
    .sort((a, b) => b.nomor.length - a.nomor.length)[0]?.nomor || '';
  return {
    invoice: byType(['INVOICE']),
    packingList: byType(['PACKING LIST']),
    kontrak: byType(['KONTRAK', 'CONTRACT']),
    awb: byType(['AWB', 'AIR WAYBILL']),
    persetujuanTlddp: byType([
      'PERSETUJUAN MENERIMA SUBKONTRAK DARI TLDDP',
      'PERSETUJUAN SUBKONTRAK DARI TLDDP',
    ]),
    dokumenLain: docs,
  };
}

function diagnosticText(pages, record, unreadFields) {
  const mask = (line) => line
    .replace(/\b\d{15,}\b/g, '[NOMOR PANJANG DISEMBUNYIKAN]')
    .replace(/\b\d{16}\b/g, '[NPWP/NIK DISEMBUNYIKAN]');
  const sample = pages.flatMap((p) => [`--- HALAMAN ${p.pageNo} ---`, ...p.lines.slice(0, 45)])
    .slice(0, 180).map(mask).join('\n');
  return [
    `File: ${record.fileName || '-'}`,
    `Halaman: ${pages.length}`,
    `Karakter teks terbaca: ${record.diagnostic.textLength}`,
    `Jenis terdeteksi: ${record.jenisDokumen || 'TIDAK TERBACA'}`,
    `Field tidak terbaca: ${unreadFields.join(', ') || '-'}`,
    '',
    'Cuplikan teks hasil PDF.js (NPWP/NIK/nomor panjang disembunyikan):',
    sample || '[Tidak ada teks; kemungkinan PDF hasil scan]',
  ].join('\n');
}

export function parseCeisaText(pages, fileName = '') {
  const rawPages = Array.isArray(pages)
    ? pages
    : [{ pageNo: 1, lines: String(pages).split(/\r?\n/), text: String(pages) }];
  const safePages = rawPages.map((page, index) => {
    const lines = (page.lines?.length ? page.lines : String(page.text || '').split(/\r?\n/))
      .map((line) => normalizeText(line)).filter(Boolean);
    const text = lines.join('\n');
    return {
      ...page,
      pageNo: page.pageNo || index + 1,
      lines,
      text,
      textLength: page.textLength ?? text.replace(/\s/g, '').length,
      itemCount: page.itemCount ?? lines.length,
    };
  });
  const fullText = safePages.map((p) => p.text).join('\n');
  const allLines = safePages.flatMap((p) => p.lines);
  const textLength = safePages.reduce((sum, p) => sum + (p.textLength || 0), 0);
  const isScanned = textLength < 80;

  const nomorPengajuan = clean(firstMatch(fullText, [
    /(?:Nomor|No\.?)\s*(?:Pengajuan|Aju)\s*:\s*\n?\s*([A-Z0-9][A-Z0-9-]{8,})/i,
    /(?:Nomor|No\.?)\s*(?:Pengajuan|Aju)\s*\n\s*([A-Z0-9][A-Z0-9-]{8,})/i,
  ]) || labelValue(allLines, ['Nomor Pengajuan', 'No Pengajuan', 'Nomor Aju', 'No Aju']))
    .replace(/\s+/g, '');
  const nomorPendaftaran = clean(firstMatch(fullText, [
    /(?:Nomor|No\.?)\s*Pendaftaran\s*:\s*\n?\s*([A-Z0-9][A-Z0-9-]*)/i,
    /(?:Nomor|No\.?)\s*Pendaftaran\s*\n\s*([A-Z0-9][A-Z0-9-]*)/i,
  ]) || labelValue(allLines, ['Nomor Pendaftaran', 'No Pendaftaran']))
    .split(/\s+/)[0] || '';
  const jenisDokumen = detectJenis(fullText, nomorPengajuan);
  const tanggalRaw = firstMatch(fullText, [
    new RegExp(`(?:Nomor|No\\.?)\\s*Pendaftaran\\s*:\\s*[A-Z0-9-]+[^\\n]*\\n[^\\n]*?Tanggal\\s*:\\s*(${DATE_RE})`, 'i'),
    new RegExp(`Tanggal\\s*(?:Pendaftaran|Pengajuan|Dokumen)?\\s*:\\s*(${DATE_RE})`, 'i'),
    new RegExp(`Tanggal\\s*(?:Pendaftaran|Pengajuan|Dokumen)?\\s*\\n\\s*(${DATE_RE})`, 'i'),
  ]) || labelValue(allLines, ['Tanggal Pendaftaran', 'Tanggal Pengajuan', 'Tanggal Dokumen', 'Tanggal']);

  const parties = parseParties(allLines, fullText);
  const supporting = parseSupportingDocs(safePages, fullText, allLines);

  let valuta = firstMatch(fullText, [
    /(?:Valuta|Mata Uang|Currency)\s*:\s*([A-Z]{3})\b/i,
    /(?:Harga|Nilai CIF|CIF|FOB|Nilai Pabean)[^\n:]*:\s*([A-Z]{3})\s+[\d.,]+/i,
    /\b(USD|EUR|SGD|CNY|JPY|IDR)\s+[\d.,]+\b/i,
  ]).toUpperCase();
  if (!valuta && /Harga penyerahan\s*\(Rp\)|Nilai Penggantian\/Nilai Jasa|\(Rp\)/i.test(fullText)) valuta = 'IDR';
  const kurs = parseNumber(firstMatch(fullText, [
    /(?:Kurs(?:\s+Valuta)?|NDPBM|Nilai Tukar)[^:\n]*:\s*(?:Rp\.?\s*)?([\d.,]+)/i,
    /(?:USD|EUR|SGD|CNY|JPY)\s*1\s*=\s*(?:Rp\.?\s*)?([\d.,]+)/i,
  ]));

  const fieldValues = {
    'Jenis dokumen': jenisDokumen,
    'Nomor Pengajuan': nomorPengajuan,
    'Nomor Pendaftaran': nomorPendaftaran,
    Tanggal: tanggalRaw,
    'Pengusaha TPB / Pengirim': parties.pengirim,
    'Penerima barang': parties.penerima,
    Valuta: valuta,
    Invoice: supporting.invoice,
    'Packing List': supporting.packingList,
    Kontrak: supporting.kontrak,
    AWB: supporting.awb,
    'Persetujuan TLDDP': supporting.persetujuanTlddp,
  };
  const allUnreadFields = Object.entries(fieldValues)
    .filter(([, value]) => !value)
    .map(([label]) => label);
  const optionalUnreadFields = allUnreadFields
    .filter((label) => ['AWB', 'Persetujuan TLDDP', 'Kontrak'].includes(label));
  const unreadFields = allUnreadFields.filter((label) => !optionalUnreadFields.includes(label));
  const coreUnread = unreadFields;
  const warnings = [];
  if (isScanned) {
    warnings.push(`File ${fileName || 'PDF'} hampir tidak memiliki teks terbaca (${textLength} karakter). Kemungkinan hasil scan/foto; perlu OCR sebelum bisa dibaca otomatis.`);
  } else if (coreUnread.length) {
    warnings.push(`File ${fileName || 'PDF'}: field tidak terbaca: ${coreUnread.join(', ')}.`);
  }

  const record = {
    id: globalThis.crypto?.randomUUID?.() || `doc-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    fileName,
    jenisDokumen,
    nomorPengajuan,
    nomorPendaftaran,
    tanggal: toISODate(tanggalRaw),
    status: 'Completed',
    notes: '',
    pengirim: parties.pengirim,
    penerima: parties.penerima,
    valuta,
    kurs,
    ...supporting,
    inputDate: new Date().toISOString().slice(0, 10),
    warnings,
    unreadFields,
    optionalUnreadFields,
    isScanned,
    diagnostic: {
      pageCount: safePages.length,
      textLength,
      itemCount: safePages.reduce((sum, p) => sum + (p.itemCount || 0), 0),
      unreadFields,
      optionalUnreadFields,
      text: '',
    },
  };
  record.diagnostic.text = diagnosticText(safePages, record, [...unreadFields, ...optionalUnreadFields.map((f) => `${f} (mungkin memang tidak ada)`)]);
  return record;
}
