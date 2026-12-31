export function exportRows(list) {
  return list.map((r) => ({
    'No Pendaftaran': r.nomorPendaftaran,
    Status: r.status,
    'Jenis Dokumen': r.jenisDokumen,
    'Due date': r.tanggal,
    Notes: r.notes,
    'Nomor Pengajuan': r.nomorPengajuan,
    'Asal (Nama Pengirim)': r.pengirim,
    'Tujuan (Nama Penerima)': r.penerima,
    'Input Date': r.inputDate,
    Valuta: r.valuta,
    Kurs: r.kurs || '',
    'Total Harga': r.totalHarga,
    Invoice: r.invoice,
    'Packing List': r.packingList,
    Kontrak: r.kontrak,
    AWB: r.awb,
    'Persetujuan Menerima Subkontrak dari TLDDP': r.persetujuanTlddp,
    'Jumlah Baris Barang': r.barang?.length || 0,
    'Ringkasan Barang': (r.barang || []).map((b) => `${b.nama} (${b.jumlah} ${b.satuan})`).join('; '),
    'File Asal': r.fileName || '',
  }));
}

export function detailRows(list) {
  return list.flatMap((r) => (r.barang?.length ? r.barang : [{}]).map((b, i) => ({
    'Jenis Dokumen': r.jenisDokumen,
    'No Pendaftaran': r.nomorPendaftaran,
    'Nomor Pengajuan': r.nomorPengajuan,
    Tanggal: r.tanggal,
    'Asal (Nama Pengirim)': r.pengirim,
    'Tujuan (Nama Penerima)': r.penerima,
    No: i + 1,
    'Nama Barang': b.nama || '',
    'Kode Barang': b.kodeBarang || '',
    'Pos Tarif/HS': b.hs || '',
    Jumlah: b.jumlah ?? '',
    'Jenis Satuan': b.satuan || '',
    'Berat Bersih (Kg)': b.beratBersih ?? '',
    'Volume (m3)': b.volume ?? '',
    Valuta: r.valuta,
    Harga: b.harga ?? '',
  })));
}

export function supportingRows(list) {
  return list.flatMap((r) => (r.dokumenLain || []).map((d) => ({
    'Jenis Dokumen BC': r.jenisDokumen,
    'No Pendaftaran': r.nomorPendaftaran,
    'Nomor Pengajuan': r.nomorPengajuan,
    'Jenis Dokumen Pelengkap': d.jenis,
    Nomor: d.nomor,
    Tanggal: d.tanggal,
  })));
}

function styleSheet(ws, rows) {
  const headers = Object.keys(rows[0] || {});
  ws['!cols'] = headers.map((h) => ({
    wch: Math.min(42, Math.max(13, h.length + 2, ...rows.slice(0, 100).map((r) => String(r[h] ?? '').length + 2))),
  }));
  ws['!freeze'] = { xSplit: 0, ySplit: 1 };
  ws['!autofilter'] = { ref: ws['!ref'] };
}

export function createWorkbook(XLSX, list) {
  const wb = XLSX.utils.book_new();
  const rekap = exportRows(list);
  const detail = detailRows(list);
  const supporting = supportingRows(list);
  const ws1 = XLSX.utils.json_to_sheet(rekap);
  const ws2 = XLSX.utils.json_to_sheet(detail);
  styleSheet(ws1, rekap);
  styleSheet(ws2, detail);
  XLSX.utils.book_append_sheet(wb, ws1, 'Rekap');
  XLSX.utils.book_append_sheet(wb, ws2, 'Detail Barang');
  if (supporting.length) {
    const ws3 = XLSX.utils.json_to_sheet(supporting);
    styleSheet(ws3, supporting);
    XLSX.utils.book_append_sheet(wb, ws3, 'Dokumen Pelengkap');
  }
  return wb;
}
