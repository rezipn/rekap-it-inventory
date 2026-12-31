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
  'INVOICE',
  'KONTRAK',
  'CONTRACT',
  'AWB',
  'B/L',
  'COO',
  ...BC_TYPES.map((t) => `BC ${t}`),
];
const UNITS = [
  'PCE (PIECE)', 'PIECE', 'PCS', 'PCE', 'KGM', 'KG', 'LTR', 'LITER', 'MTR', 'METER',
  'YARD', 'SET', 'DOZ', 'BOX', 'CTN', 'CARTON', 'PACKAGE', 'PACK', 'ROLL', 'SHEET',
  'BTL', 'CAN', 'DRM', 'UNIT', 'PASANG', 'LEMBAR', 'BATANG', 'M2', 'M3',
];

export function parseNumber(value) {
  if (value === null || value === undefined || value === '') return 0;
  if (typeof value === 'number') return value;
  let s = String(value).trim().replace(/\s/g, '');
  if (!s || s === '-') return 0;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > lastDot && /,\d{1,4}$/.test(s)) {
    // Indonesian: 1.234.567,89
    s = s.replace(/\./g, '').replace(',', '.');
  } else {
    // CEISA English: 1,234,567.89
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
  m = s.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}

function clean(value = '') {
  return String(value).replace(/\s+/g, ' ').replace(/^[:\-–\s]+|[:\-–\s]+$/g, '').trim();
}

function firstMatch(text, patterns) {
  for (const pattern of patterns) {
    const m = text.match(pattern);
    if (m?.[1]) return clean(m[1]);
  }
  return '';
}

function parseParties(lines) {
  const parties = [];
  for (const line of lines) {
    const regex = /(?:^|\s)(\d{1,2})\.\s*Nama\s*:\s*(.*?)(?=\s+\d{1,2}\.\s*Nama\s*:|$)/gi;
    let m;
    while ((m = regex.exec(line))) {
      const name = clean(m[2].replace(/\s+\d{1,2}\.\s*(Alamat|NPWP|NITKU).*$/i, ''));
      if (name && !/^(PEJABAT|PENGUSAHA)$/i.test(name)) parties.push({ no: Number(m[1]), name });
    }
  }
  const unique = [];
  for (const p of parties) if (!unique.some((x) => x.no === p.no)) unique.push(p);
  unique.sort((a, b) => a.no - b.no);
  return {
    pengirim: unique[0]?.name || '',
    penerima: unique[1]?.name || '',
  };
}

function parseSupportingDocs(pages, fullText) {
  const docs = [];
  const add = (jenis, nomor, tanggal = '') => {
    jenis = clean(jenis).toUpperCase();
    nomor = clean(nomor).replace(/\s+Tgl\.?.*$/i, '');
    if (!jenis || !nomor || nomor === '-') return;
    const key = `${jenis}|${nomor}`;
    if (!docs.some((d) => `${d.jenis}|${d.nomor}` === key)) {
      docs.push({ jenis, nomor, tanggal: toISODate(tanggal) });
    }
  };

  for (const page of pages) {
    for (const line of page.lines) {
      const row = line.match(/^\d+\s+(.+?)\s+(\S+(?:\/\S+)*)\s+(\d{1,2}[-/]\d{1,2}[-/]\d{4})$/);
      if (row) {
        const rawType = clean(row[1]).toUpperCase();
        const known = SUPPORTING_TYPES.find((t) => rawType === t || rawType.startsWith(`${t} `));
        if (known) add(known, row[2], row[3]);
      }
    }
  }

  const labelPatterns = [
    ['INVOICE', /(?:^|\n)\s*(?:\d+\.\s*)?Invoice\s*:\s*([^\n]+?)(?:\s+Tgl\.?\s*(\d{1,2}[-/]\d{1,2}[-/]\d{4}))?(?:\n|$)/i],
    ['PACKING LIST', /(?:^|\n)\s*(?:\d+\.\s*)?Packing List\s*:\s*([^\n]+?)(?:\s+Tgl\.?\s*(\d{1,2}[-/]\d{1,2}[-/]\d{4}))?(?:\n|$)/i],
    ['KONTRAK', /(?:^|\n)\s*(?:\d+\.\s*)?Kontrak\s*:\s*([^\n]+?)(?:\s+Tgl\.?\s*(\d{1,2}[-/]\d{1,2}[-/]\d{4}))?(?:\n|$)/i],
    ['AWB', /(?:^|\n)\s*(?:\d+\.\s*)?(?:AWB|Air Waybill)\s*(?:No\.?|Nomor)?\s*:\s*([^\n]+?)(?:\s+Tgl\.?\s*(\d{1,2}[-/]\d{1,2}[-/]\d{4}))?(?:\n|$)/i],
    ['PERSETUJUAN MENERIMA SUBKONTRAK DARI TLDDP', /PERSETUJUAN MENERIMA SUBKONTRAK DARI TLDDP\s+(\S+)\s+(\d{1,2}[-/]\d{1,2}[-/]\d{4})/i],
  ];
  for (const [jenis, pattern] of labelPatterns) {
    const m = fullText.match(pattern);
    if (m) add(jenis, m[1], m[2] || '');
  }

  for (let i = docs.length - 1; i >= 0; i--) {
    if (docs.some((d, j) => j !== i && d.jenis === docs[i].jenis && d.nomor.startsWith(docs[i].nomor) && d.nomor.length > docs[i].nomor.length)) {
      docs.splice(i, 1);
    }
  }
  // Header Kontrak can be visually truncated; prefer the longest supporting-table value.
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

function parseGoods(pages) {
  const goods = [];
  for (const page of pages) {
    if (/KONVERSI PEMAKAIAN BAHAN/i.test(page.text)) continue;
    const lines = page.lines;
    const starts = [];
    lines.forEach((line, i) => {
      if (/^\d+\s+-\s*(Pos Tarif\/HS|Kode Barang)\b/i.test(line)) starts.push(i);
    });
    starts.forEach((start, idx) => {
      const end = starts[idx + 1] ?? lines.findIndex((l, i) => i > start && /E\. TANDA TANGAN|Rangkap ke-/i.test(l));
      const block = lines.slice(start, end > start ? end : lines.length);
      const blockText = block.join('\n');
      const hs = firstMatch(blockText, [/Pos Tarif\/HS\s*:\s*([0-9.]+)/i]);
      const kodeBarang = clean(firstMatch(blockText, [/Kode Barang\s*:\s*([^\n]+?)(?:\s+(?:PCE|PIECE|PCS|KGM|KG|LTR|MTR|YARD|SET|DOZ|BOX|CTN|PACKAGE|ROLL|UNIT)\b.*)?$/im]));
      const nameMatch = blockText.match(/-\s*([^-\n][^\n]*?),\s*Merk\s*:/i);
      let nama = nameMatch ? clean(nameMatch[1]) : '';
      if (!nama) {
        const alt = block.find((l) => /^-\s*[A-Z0-9][A-Z0-9 /().-]{2,}$/i.test(l) && !/Pos Tarif|Kode Barang|Kategori/i.test(l));
        nama = alt ? clean(alt.replace(/^-\s*/, '')) : '';
      }

      let jumlah = 0;
      let satuan = '';
      for (let i = 0; i < block.length; i++) {
        const line = block[i];
        const qty = line.match(/-\s*([\d.,]+)\s*(?:-\s*[\d.,]+)?\s*$/);
        const next = block[i + 1] || '';
        const unitInNext = UNITS.find((u) => new RegExp(`^${u.replace(/[()]/g, '\\$&')}\\b`, 'i').test(next.trim()));
        const unitInLine = UNITS.find((u) => new RegExp(`\\b${u.replace(/[()]/g, '\\$&')}\\b`, 'i').test(line));
        if (/Pos Tarif\/HS/i.test(line) && qty) {
          jumlah = parseNumber(qty[1]);
          satuan = unitInNext || unitInLine || '';
          break;
        }
        if (!jumlah && qty && unitInNext) {
          jumlah = parseNumber(qty[1]);
          satuan = unitInNext;
        }
      }
      const longestUnit = [...UNITS].sort((a, b) => b.length - a.length)
        .find((u) => new RegExp(`\\b${u.replace(/[()]/g, '\\$&')}(?![A-Z0-9])`, 'i').test(blockText));
      if (longestUnit && longestUnit.length > satuan.length) satuan = longestUnit;

      const moneyCandidates = [];
      for (const line of block) {
        if (/Pos Tarif\/HS/i.test(line)) {
          const nums = [...line.matchAll(/-\s*([\d.,]+)/g)].map((m) => parseNumber(m[1]));
          if (nums.length > 1) moneyCandidates.push(nums.at(-1));
        } else if (/^-\s*[\d.,]+$/.test(line.trim())) {
          moneyCandidates.push(parseNumber(line.replace('-', '')));
        }
        const labelled = line.match(/(?:Harga|Nilai|CIF|FOB)[^:]*:\s*(?:[A-Z]{3}\s*)?([\d.,]+)/i);
        if (labelled) moneyCandidates.push(parseNumber(labelled[1]));
      }
      const harga = moneyCandidates.filter((n) => n > 0).sort((a, b) => b - a)[0] || 0;

      const afterName = nameMatch ? blockText.slice(blockText.indexOf(nameMatch[0]) + nameMatch[0].length) : '';
      const decimals = [...afterName.matchAll(/-\s*(\d[\d.,]*)/g)].map((m) => parseNumber(m[1]));
      const beratBersih = decimals[0] || 0;
      const volume = decimals[1] || 0;

      if (nama || kodeBarang || jumlah) {
        goods.push({
          nama: nama || kodeBarang || 'Barang tanpa nama',
          kodeBarang,
          hs,
          jumlah,
          satuan: satuan.toUpperCase(),
          beratBersih,
          volume,
          harga,
        });
      }
    });
  }
  return goods;
}

export function parseCeisaText(pages, fileName = '') {
  const safePages = Array.isArray(pages)
    ? pages
    : [{ pageNo: 1, lines: String(pages).split(/\r?\n/), text: String(pages) }];
  const fullText = safePages.map((p) => p.text).join('\n');
  const allLines = safePages.flatMap((p) => p.lines);

  const jenisDokumen = firstMatch(fullText, [
    /(?:^|\n)\s*(BC\s*(?:2\.6\.1|2\.6\.2|2\.3|2\.5|2\.7|3\.0|4\.0|4\.1))\s*(?:\n|$)/i,
    /\b(BC\s*(?:2\.6\.1|2\.6\.2|2\.3|2\.5|2\.7|3\.0|4\.0|4\.1))\b/i,
  ]).replace(/\s+/g, ' ').toUpperCase();

  const nomorPengajuan = firstMatch(fullText, [
    /Nomor Pengajuan\s*:\s*\n?\s*([A-Z0-9]+)/i,
  ]);
  const nomorPendaftaran = firstMatch(fullText, [
    /Nomor Pendaftaran\s*:\s*([A-Z0-9-]+)/i,
  ]);
  const tanggalRaw = firstMatch(fullText, [
    /Nomor Pendaftaran\s*:\s*[A-Z0-9-]+[^\n]*\n[^\n]*?Tanggal\s*:\s*(\d{1,2}[-/]\d{1,2}[-/]\d{4})/i,
    /(?:C\. JENIS TRANSAKSI[^\n]*\n)?\s*Tanggal\s*:\s*(\d{1,2}[-/]\d{1,2}[-/]\d{4})/i,
  ]);

  const parties = parseParties(allLines);
  const supporting = parseSupportingDocs(safePages, fullText);
  const barang = parseGoods(safePages);

  let valuta = firstMatch(fullText, [
    /(?:Valuta|Mata Uang)\s*:\s*([A-Z]{3})\b/i,
    /(?:Harga|Nilai CIF|CIF|FOB)[^\n:]*:\s*([A-Z]{3})\s+[\d.,]+/i,
  ]).toUpperCase();
  if (!valuta && /Harga penyerahan\s*\(Rp\)|Nilai Penggantian\/Nilai Jasa/i.test(fullText)) valuta = 'IDR';
  const kurs = parseNumber(firstMatch(fullText, [/Kurs(?:\s+Valuta)?\s*:\s*([\d.,]+)/i]));

  const goodsTotal = barang.reduce((sum, item) => sum + (Number(item.harga) || 0), 0);
  const labelledTotal = parseNumber(firstMatch(fullText, [
    /Nilai Penggantian\/Nilai Jasa\s*:\s*([\d.,]+)/i,
    /Harga Penyerahan\s*:\s*([\d.,]+)/i,
    /(?:Nilai CIF|CIF)\s*:\s*(?:[A-Z]{3}\s*)?([\d.,]+)/i,
    /(?:Nilai FOB|FOB)\s*:\s*(?:[A-Z]{3}\s*)?([\d.,]+)/i,
  ]));

  const warnings = [];
  if (!jenisDokumen) warnings.push('Jenis dokumen BC tidak ditemukan');
  if (!nomorPengajuan) warnings.push('Nomor Pengajuan tidak ditemukan');
  if (!nomorPendaftaran) warnings.push('Nomor Pendaftaran tidak ditemukan');
  if (!tanggalRaw) warnings.push('Tanggal dokumen tidak ditemukan');
  if (!barang.length) warnings.push('Detail barang tidak ditemukan, periksa PDF atau isi manual');

  return {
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
    totalHarga: goodsTotal || labelledTotal,
    ...supporting,
    barang,
    inputDate: new Date().toISOString().slice(0, 10),
    warnings,
  };
}
