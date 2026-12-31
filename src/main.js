import * as pdfjs from 'pdfjs-dist/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url';
import * as XLSX from 'xlsx';
import { extractPdfPages } from './pdfText.js';
import { parseCeisaText, parseNumber } from './parser.js';
import { createWorkbook, exportRows } from './exporter.js';
import { attachSupportingRows, findDuplicate, parseImportRows, summarizeImport } from './importer.js';
import '@fontsource/poppins/300.css';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import '@fontsource/poppins/800.css';
import { BACKGROUND_IMAGE } from './background.js';
import { PAGE_BACKGROUND_IMAGE } from './pageBackground.js';
import './style.css';

document.documentElement.style.setProperty('--bg-image', `url("${BACKGROUND_IMAGE}")`);
document.documentElement.style.setProperty('--page-bg-image', `url("${PAGE_BACKGROUND_IMAGE}")`);

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const STORAGE_KEY = 'rekap-it-inventory-v1';
const STATUSES = ['Not started', 'In progress', 'Blocked', 'Completed'];
const BC_TYPES = ['BC 2.3', 'BC 2.5', 'BC 2.6.1', 'BC 2.6.2', 'BC 2.7', 'BC 3.0', 'BC 4.0', 'BC 4.1'];

let records = loadRecords();
let drafts = [];
let editing = null;
let detailId = null;
let importPreview = null;
let filters = { q: '', jenis: '', status: '', from: '', to: '' };
let toastTimer;
let hasRendered = false;

const app = document.querySelector('#app');
const toastBox = document.createElement('div');
toastBox.className = 'toast-box';
toastBox.setAttribute('aria-live', 'polite');
document.body.appendChild(toastBox);

function loadRecords() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    // Drop legacy quantity/price data so it never reappears in UI or export.
    return parsed.map(({ barang, totalHarga, ...record }) => record);
  } catch {
    return [];
  }
}

function saveRecords() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

function esc(value = '') {
  return String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

function fmtDate(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function fmtNum(value, digits = 0) {
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(value) || 0);
}

function statusClass(status) {
  return String(status || 'kosong').toLowerCase().replaceAll(' ', '-');
}

function statusLabel(status) {
  return status || '-';
}

function filteredRecords() {
  const q = filters.q.trim().toLowerCase();
  return records.filter((r) => {
    if (filters.jenis && r.jenisDokumen !== filters.jenis) return false;
    if (filters.status && r.status !== filters.status) return false;
    if (filters.from && (!r.tanggal || r.tanggal < filters.from)) return false;
    if (filters.to && (!r.tanggal || r.tanggal > filters.to)) return false;
    if (!q) return true;
    const haystack = [
      r.jenisDokumen, r.nomorPengajuan, r.nomorPendaftaran, r.pengirim, r.penerima,
      r.invoice, r.packingList, r.kontrak, r.awb, r.persetujuanTlddp, r.notes,
      ...(r.dokumenLain || []).flatMap((d) => [d.jenis, d.nomor]),
    ].join(' ').toLowerCase();
    return haystack.includes(q);
  }).sort((a, b) => (b.tanggal || '').localeCompare(a.tanggal || '') || (b.inputDate || '').localeCompare(a.inputDate || ''));
}

function duplicateOf(record, excludeId = '') {
  return findDuplicate({ ...record, id: excludeId || record.id }, records);
}

function pad2(n) { return String(n).padStart(2, '0'); }

const BC_COLORS = ['#7c3aed','#a855f7','#d94f9b','#f06bb0','#5b5bd6','#38b6d3','#8b5cf6','#ec4899'];
function recordDate(r){ return r.tanggal || r.inputDate || ''; }
function renderRadial(entrance=false){
  const groups=BC_TYPES.map((type,i)=>({type,count:records.filter(r=>r.jenisDokumen===type).length,color:BC_COLORS[i]}));
  const total=groups.reduce((a,g)=>a+g.count,0), max=Math.max(1,...groups.map(g=>g.count));
  const SLOTS=48;
  // Alokasi segmen proporsional yang jumlahnya selalu tepat SLOTS (largest remainder),
  // kelompok berisi minimal 1 segmen, supaya jarak antar segmen konsisten.
  const raw=groups.map(g=>total?g.count/total*SLOTS:0);
  const alloc=raw.map((v,i)=>groups[i].count?Math.max(1,Math.floor(v)):0);
  let diff=SLOTS-alloc.reduce((a,b)=>a+b,0);
  const order=groups.map((g,i)=>i).sort((a,b)=>(raw[b]-Math.floor(raw[b]))-(raw[a]-Math.floor(raw[a])));
  for(let k=0;diff>0;k=(k+1)%order.length){ if(groups[order[k]].count){alloc[order[k]]++;diff--;} }
  for(let k=order.length-1;diff<0;k=(k-1+order.length)%order.length){ const i=order[k]; if(alloc[i]>1){alloc[i]--;diff++;} }
  const ticks=[]; let cursor=0;
  const tick=(color,len,opacity,title='')=>{
    const a=(cursor/SLOTS)*Math.PI*2-Math.PI/2, r1=74, r2=r1+len;
    const f=n=>Math.round(n*10)/10;
    ticks.push(`<line class="radial-tick${title?'':' radial-tick-empty'}" pathLength="100" style="--tick-delay:${250+cursor*32}ms" x1="${f(120+Math.cos(a)*r1)}" y1="${f(120+Math.sin(a)*r1)}" x2="${f(120+Math.cos(a)*r2)}" y2="${f(120+Math.sin(a)*r2)}" stroke="${color}" stroke-width="9" stroke-linecap="round" opacity="${opacity}">${title}</line>`);
    cursor++;
  };
  groups.forEach((g,i)=>{
    const len=20+(g.count/max)*18;
    for(let k=0;k<alloc[i];k++) tick(g.color,len,(.6+.4*(g.count/max)).toFixed(2),`<title>${g.type}: ${g.count} dokumen</title>`);
  });
  for(;cursor<SLOTS;) tick('#eadfea',20,.75);
  return `<article class="card radial-card${entrance ? ' radial-animate' : ''}">
    <div class="card-head"><div><p class="eyebrow">SUMMARY</p><h2>Dokumen per jenis BC</h2></div><span class="saved-pill"><span data-count="${total}" data-count-delay="250">0</span> tercatat</span></div>
    <div class="radial-wrap">
      <svg class="radial-chart" viewBox="0 0 240 240" role="img" aria-label="Chart radial dokumen per jenis BC">${ticks.join('')}
        <text x="120" y="112" text-anchor="middle" class="radial-label">SUMMARY</text>
        <text x="120" y="146" text-anchor="middle" class="radial-total" data-count="${total}" data-count-delay="250">0</text>
      </svg>
      <div class="radial-legend">${groups.map((g,i)=>`<div style="--legend-delay:${350+i*130}ms"><i style="background:${g.color}"></i><span>${g.type}</span><strong data-count="${g.count}" data-count-delay="${350+i*130}">0</strong><small data-count="${total?Math.round(g.count/total*100):0}" data-suffix="%" data-count-delay="${350+i*130}">0%</small></div>`).join('')}</div>
    </div>
  </article>`;
}
function renderActivity(entrance=false){
  const counts=new Map();
  records.forEach(r=>{const d=recordDate(r); if(d) counts.set(d,(counts.get(d)||0)+1)});
  const dates=[...counts.keys()].sort();
  const end=dates.length?new Date(dates[dates.length-1]+'T00:00:00'):new Date();
  const days=[]; for(let i=83;i>=0;i--){const d=new Date(end);d.setDate(end.getDate()-i);const iso=d.toISOString().slice(0,10);days.push({date:d,iso,count:counts.get(iso)||0})}
  const max=Math.max(1,...days.map(d=>d.count));
  const sum=(arr)=>arr.reduce((a,d)=>a+d.count,0);
  const week=sum(days.slice(-7)), prevWeek=sum(days.slice(-14,-7));
  const month=sum(days.slice(-30)), prevMonth=sum(days.slice(-60,-30));
  const delta=(a,b)=>b?`${a>=b?'↑':'↓'} ${Math.abs(Math.round((a-b)/b*100))}%`:(a?'↑ 100%':'—');
  const fmtShort=(d)=>d.toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'});
  return `<article class="card activity-card${entrance ? ' activity-animate' : ''}">
    <div class="activity-head">
      <div><p class="eyebrow">ACTIVITY TRACKER</p><h2>Aktivitas dokumen</h2><p>${fmtShort(days[0].date)} — ${fmtShort(days[83].date)} · berdasarkan tanggal dokumen</p></div>
      <div class="activity-totals">
        <div><span>◆ Mingguan</span><strong><span data-count="${week}">0</span> <em>${delta(week,prevWeek)}</em></strong><small>dibanding ${fmtNum(prevWeek)} minggu lalu</small></div>
        <div><span>✦ Bulanan</span><strong><span data-count="${month}">0</span> <em>${delta(month,prevMonth)}</em></strong><small>dibanding ${fmtNum(prevMonth)} bulan lalu</small></div>
      </div>
    </div>
    <div class="heatmap" role="img" aria-label="Heatmap aktivitas dokumen 84 hari terakhir">
      ${days.map((d,i)=>{const level=d.count===0?0:Math.min(5,Math.ceil(d.count/max*5));return `<span class="heat level-${level}" style="--heat-delay:${450+i*11}ms" title="${fmtShort(d.date)} · ${d.count} dokumen" ${d.count?`data-count="${d.count}"`:''}>${d.count?0:''}</span>`}).join('')}
    </div>
    <div class="heat-scale"><span>Sedikit</span><i class="level-0"></i><i class="level-1"></i><i class="level-2"></i><i class="level-3"></i><i class="level-4"></i><i class="level-5"></i><span>Banyak</span><small>Arahkan kursor ke kotak untuk tanggal & jumlah</small></div>
  </article>`;
}
function renderStatusCard(byStatus){
  return `<article class="card status-card">
    <div class="card-head"><div><p class="eyebrow">STATUS</p><h2>Alur dokumen</h2></div><span class="saved-pill"><span data-count="${records.length}">0</span> tersimpan lokal</span></div>
    <div class="status-bars">${byStatus.map(({status,count})=>`
      <div class="status-row"><span class="status-name">${esc(status)}</span>
      <div class="bar-track"><div class="bar-fill ${statusClass(status)}" style="width:${records.length?Math.max(count/records.length*100,count?10:0):0}%">${count?`<em data-count="${count}">0</em>`:''}</div></div>
      <span class="status-count" data-count="${records.length?Math.round(count/records.length*100):0}" data-suffix="%">0%</span></div>`).join('')}
    </div>
    <p class="status-note">Upload PDF, periksa hasil baca, simpan ke rekap, lalu export Excel. Semua diproses lokal di browser.</p>
  </article>`;
}

let countAnimationFrame = 0;
function animateCounts(entrance = false){
  cancelAnimationFrame(countAnimationFrame);
  const els=[...document.querySelectorAll('[data-count]')];
  const finalText=(el)=>fmtNum(Number(el.dataset.count)||0)+(el.dataset.suffix||'');
  // Reserve the final width up front so digits never push labels/buttons around.
  els.forEach(el=>{
    if(el instanceof HTMLElement){
      el.style.minWidth=`${finalText(el).length}ch`;
    }
  });
  if(!entrance || matchMedia('(prefers-reduced-motion: reduce)').matches){
    els.forEach(el=>{el.textContent=finalText(el)});return;
  }
  // Start visibly from zero after the header reveal begins. Ease-in-out keeps
  // movement perceptible through the whole two seconds (the old quartic
  // ease-out reached ~94% in the first half, so it looked already finished).
  const duration=2000, baseDelay=320;
  els.forEach(el=>{el.textContent=`0${el.dataset.suffix||''}`;el.classList.add('is-counting')});
  let start;
  const tick=(now)=>{
    if(start===undefined) start=now;
    let done=true;
    els.forEach(el=>{
      const target=Number(el.dataset.count)||0;
      const delay=baseDelay+(Number(el.dataset.countDelay)||0);
      const t=Math.min(1,Math.max(0,(now-start-delay)/(duration-delay)));
      if(t<1) done=false;
      const eased=t<.5 ? 4*t*t*t : 1-Math.pow(-2*t+2,3)/2;
      let shown=fmtNum(Math.round(target*eased));
      // Reference feel: digits briefly scramble/blur, then settle exactly.
      if(target>=10 && t>.04 && t<.86){
        const scrambleChance=(1-t)*.32;
        shown=shown.replace(/\d/g,(digit,index)=>index>0 && Math.random()<scrambleChance ? String(Math.floor(Math.random()*10)) : digit);
      }
      el.textContent=shown+(el.dataset.suffix||'');
      if(t>=1) el.classList.remove('is-counting');
    });
    if(!done && els[0]?.isConnected) countAnimationFrame=requestAnimationFrame(tick);
  };
  countAnimationFrame=requestAnimationFrame(tick);
}

function render() {
  const entrance = !hasRendered;
  const list = filteredRecords();
  const now = new Date();
  const thisMonth = records.filter((r) => r.tanggal?.startsWith(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)).length;
  const completed = records.filter((r) => r.status === 'Completed').length;
  const pending = records.filter((r) => r.status !== 'Completed').length;
  const bcKinds = new Set(records.map((r) => r.jenisDokumen).filter(Boolean)).size;
  const detail = records.find((r) => r.id === detailId);
  const pct = records.length ? Math.round(completed / records.length * 100) : 0;
  const byStatus = STATUSES.map((status) => ({
    status,
    count: records.filter((r) => r.status === status).length,
  }));
  const recent = [...records]
    .sort((a, b) => (b.inputDate || '').localeCompare(a.inputDate || '') || (b.tanggal || '').localeCompare(a.tanggal || ''))
    .slice(0, 4);

  app.innerHTML = `
  <div class="app-shell${entrance ? ' entrance' : '' }">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark"><span></span><span></span></div>
        <strong>Rekap</strong>
      </div>
      <nav class="pill-nav" aria-label="Navigasi utama">
        <button class="active" data-action="scroll-to" data-target=".page-head">▦&ensp;Dashboard</button>
        <button data-action="scroll-to" data-target="#panel-dokumen">▤&ensp;Dokumen</button>
        <button data-action="choose-files">⇪&ensp;Upload</button>
        <button data-action="scroll-to" data-target="#panel-dokumen">⇩&ensp;Export</button>
      </nav>
      <div class="top-actions">
        <span class="privacy-pill">🔒 PDF diproses lokal</span>
        <div class="profile-chip"><span class="avatar">R</span><span class="profile-text"><strong>IT Inventory</strong><small>Dokumen BC / CEISA</small></span></div>
      </div>
    </header>

    <section class="page-head">
      <h1>Dashboard</h1>
      <div class="head-stats">
        <div><strong data-count="${records.length}">0</strong><span>Total<br>dokumen</span></div>
        <div><strong data-count="${thisMonth}">0</strong><span>Dokumen<br>bulan ini</span></div>
        <div><strong data-count="${completed}">0</strong><span>Completed<br>dokumen</span></div>
      </div>
      <div class="head-actions">
        <button class="btn ghost pill" data-action="manual-add">Input manual&ensp;＋</button>
        <button class="btn ghost pill" data-action="choose-import">Import Excel/CSV</button>
        <button class="btn dark pill" data-action="choose-files">Upload PDF&ensp;＋</button>
      </div>
    </section>

    <section class="bento">
      <div class="bento-main">
        ${renderActivity(entrance)}
        <div class="summary-grid">
          ${renderRadial(entrance)}
          ${renderStatusCard(byStatus)}
        </div>
      </div>

      <aside class="bento-side">
        <label class="visual-card" id="dropzone">
          <input id="file-input" type="file" accept="application/pdf,.pdf" multiple hidden>
          <div class="visual-top">
            <span>Progress rekap</span>
            <strong data-count="${pct}" data-suffix="%">0%</strong>
            <span>Dokumen completed</span>
            <strong data-count="${completed}">0</strong>
          </div>
          <div class="visual-bottom">
            <p>Halo, siap rekap<br>dokumen hari ini?</p>
            <div class="visual-cta"><span>Tarik PDF BC/CEISA ke sini, atau klik untuk memilih file</span><i>⇪</i></div>
          </div>
        </label>

        <article class="card recent-card">
          <div class="card-head"><h2>Dokumen terakhir <sup>${pad2(recent.length)}</sup></h2><span class="mini-arrow">↗</span></div>
          ${recent.length ? `<div class="recent-list">${recent.map((r, i) => `
            <button class="recent-item" data-action="detail" data-id="${r.id}">
              <span class="recent-thumb thumb-${i % 3}"></span>
              <span class="recent-text"><strong>${esc(r.jenisDokumen || 'BC')} · ${esc(r.nomorPendaftaran || '-')}</strong><small>${esc(r.penerima || r.pengirim || '-')} · ${fmtDate(r.tanggal)}</small></span>
              <span class="status ${statusClass(r.status)}">${esc(statusLabel(r.status))}</span>
            </button>`).join('')}</div>`
          : `<div class="recent-empty"><span class="recent-thumb thumb-0"></span><p>Belum ada dokumen. Upload PDF pertama untuk mulai membuat rekap.</p></div>`}
        </article>
      </aside>
    </section>

    ${drafts.length ? renderDrafts() : ''}

    <section class="panel card" id="panel-dokumen">
      <div class="panel-head">
        <div><p class="eyebrow">REKAP</p><h2>Dokumen tersimpan</h2><p>${list.length} dari ${records.length} dokumen ditampilkan</p></div>
        <div class="export-actions">
          <input id="import-input" type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" hidden>
          <button class="btn ghost pill" data-action="choose-import">⬆ Import Excel/CSV</button>
          <button class="btn ghost pill" data-action="export-csv" ${list.length ? '' : 'disabled'}>Export CSV</button>
          <button class="btn dark pill" data-action="export-excel" ${list.length ? '' : 'disabled'}>⬇ Export Excel</button>
        </div>
      </div>
      <div class="filters">
        <label class="filter-field search"><span class="filter-label">Pencarian</span><span class="search-control"><svg class="search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg><input id="filter-q" placeholder="Cari nomor, perusahaan, invoice..." value="${esc(filters.q)}"></span></label>
        <label class="filter-field"><span class="filter-label">Jenis dokumen</span><select id="filter-jenis"><option value="">Semua jenis BC</option>${BC_TYPES.map((t) => `<option ${filters.jenis === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="filter-field"><span class="filter-label">Status</span><select id="filter-status"><option value="">Semua status</option>${STATUSES.map((s) => `<option ${filters.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
        <label class="filter-field"><span class="filter-label">Tanggal dari</span><input id="filter-from" type="date" value="${esc(filters.from)}"></label>
        <label class="filter-field"><span class="filter-label">Sampai</span><input id="filter-to" type="date" value="${esc(filters.to)}"></label>
        <div class="filter-field filter-action"><span class="filter-label" aria-hidden="true">&nbsp;</span><button class="btn ghost pill" data-action="reset-filter">Reset</button></div>
      </div>
      ${list.length ? renderTable(list) : renderEmpty()}
    </section>

    <footer>Data rekap hanya tersimpan di browser/perangkat ini. Export Excel berkala untuk backup. Website ini tidak menulis ke Google Sheet.</footer>
  </div>

  ${importPreview ? renderImportPreview() : ''}
  ${detail ? renderDetail(detail) : ''}
  ${editing ? renderEditor(editing.record) : ''}
  <div id="processing" class="processing" hidden><div class="spinner"></div><strong id="processing-text">Membaca PDF...</strong><span>Data tidak dikirim ke server.</span></div>`;

  bindEvents();
  animateCounts(entrance);
  hasRendered = true;
}

function renderEmpty() {
  return `<div class="empty">
    <div>▤</div><h3>${records.length ? 'Tidak ada dokumen yang cocok' : 'Belum ada rekap'}</h3>
    <p>${records.length ? 'Coba longgarkan pencarian atau filter tanggal.' : 'Upload PDF BC/CEISA pertama untuk mulai membuat rekap.'}</p>
    ${records.length ? '' : '<button class="btn dark pill" data-action="choose-files">Upload PDF&ensp;＋</button>'}
  </div>`;
}

function renderTable(list) {
  return `<div class="table-wrap"><table>
    <thead><tr>
      <th>Tanggal</th><th>Dokumen</th><th>Pengirim → Penerima</th><th>Dokumen pelengkap</th><th>Status</th><th></th>
    </tr></thead>
    <tbody>${list.map((r) => `<tr>
      <td><strong>${fmtDate(r.tanggal)}</strong><small>Input ${fmtDate(r.inputDate)}</small></td>
      <td><span class="bc-badge">${esc(r.jenisDokumen || '-')}</span><strong class="mono">${esc(r.nomorPendaftaran || '-')}</strong><small class="mono break">${esc(r.nomorPengajuan || '-')}</small></td>
      <td><strong>${esc(r.pengirim || '-')}</strong><small>→ ${esc(r.penerima || '-')}</small></td>
      <td><strong class="mono break">${esc(r.invoice || '-')}</strong><small>Invoice${r.packingList ? ` · PL ${esc(r.packingList)}` : ''}${r.awb ? ` · AWB ${esc(r.awb)}` : ''}</small></td>
      <td><span class="status ${statusClass(r.status)}">${esc(statusLabel(r.status))}</span>${r.notes ? `<small>${esc(r.notes)}</small>` : ''}</td>
      <td><div class="row-actions">
        <button title="Detail" data-action="detail" data-id="${r.id}">◉</button>
        <button title="Edit" data-action="edit" data-id="${r.id}">✎</button>
        <button title="Hapus" class="danger" data-action="delete" data-id="${r.id}">⌫</button>
      </div></td>
    </tr>`).join('')}</tbody>
  </table></div>`;
}

function renderDrafts() {
  return `<section class="panel draft-panel reveal">
    <div class="panel-head"><div><p class="eyebrow">HASIL BACA PDF</p><h2>Periksa sebelum simpan</h2><p>${drafts.length} dokumen menunggu. Klik edit bila ada hasil baca yang perlu dibetulkan.</p></div>
    <button class="btn ghost" data-action="clear-drafts">Buang semua</button></div>
    <div class="draft-grid">${drafts.map((d, i) => {
      const dup = duplicateOf(d);
      return `<article class="draft-card">
        <div class="draft-top"><span class="bc-badge">${esc(d.jenisDokumen || 'BC ?')}</span><span class="file-name">${esc(d.fileName)}</span></div>
        <h3>${esc(d.nomorPendaftaran || 'Tanpa nomor pendaftaran')}</h3>
        <p class="mono break">${esc(d.nomorPengajuan || '-')}</p>
        <dl>
          <div><dt>Tanggal</dt><dd>${fmtDate(d.tanggal)}</dd></div>
          <div><dt>Pengirim</dt><dd>${esc(d.pengirim || '-')}</dd></div>
          <div><dt>Penerima</dt><dd>${esc(d.penerima || '-')}</dd></div>
          <div><dt>Invoice</dt><dd class="mono break">${esc(d.invoice || '-')}</dd></div>
          <div><dt>Valuta</dt><dd>${esc(d.valuta || '-')}</dd></div>
        </dl>
        ${dup ? `<div class="alert warn">⚠ Kemungkinan duplikat dengan dokumen tersimpan ${esc(dup.jenisDokumen)} ${esc(dup.nomorPendaftaran)}.</div>` : ''}
        ${d.warnings?.length ? `<div class="alert ${d.isScanned ? 'scan' : ''}">${d.warnings.map(esc).join('<br>')}</div>` : ''}
        ${d.unreadFields?.length ? `<div class="unread-list"><strong>Tidak terbaca:</strong> ${d.unreadFields.map((f) => `<span>${esc(f)}</span>`).join('')}</div>` : ''}
        ${d.diagnostic?.text ? `<details class="diagnostic"><summary>Diagnostik teks PDF</summary><p>PDF tidak diunggah. Salin ringkasan ini bila layout file gagal dibaca.</p><textarea readonly rows="8">${esc(d.diagnostic.text)}</textarea><button type="button" class="btn ghost small" data-action="copy-diagnostic" data-index="${i}">Salin diagnostik</button></details>` : ''}
        <div class="draft-actions">
          <button class="btn ghost" data-action="edit-draft" data-index="${i}">✎ Edit</button>
          ${dup ? `<button class="btn ghost" data-action="replace-draft" data-index="${i}">Ganti data lama</button>` : ''}
          <button class="btn primary" data-action="save-draft" data-index="${i}">${dup ? 'Simpan tetap' : 'Simpan'}</button>
          <button class="btn danger-ghost" data-action="remove-draft" data-index="${i}">Buang</button>
        </div>
      </article>`;
    }).join('')}</div>
  </section>`;
}

function field(label, name, value, attrs = '', unread = []) {
  const missing = unread.includes(label) || (!value && unread.length && label !== 'Kurs');
  return `<label class="form-field ${missing ? 'is-unread' : ''}"><span>${label}${missing ? '<em>Tidak terbaca</em>' : ''}</span><input name="${name}" value="${esc(value ?? '')}" ${attrs}></label>`;
}

function renderEditor(record) {
  const isDraft = editing.kind === 'draft';
  const unread = record.unreadFields || [];
  const f = (label, name, value, attrs = '') => field(label, name, value, attrs, unread);
  return `<div class="modal-backdrop" data-action="close-editor-backdrop">
    <section class="modal" role="dialog" aria-modal="true" aria-label="Edit dokumen">
      <div class="modal-head">
        <div>
          <p class="eyebrow">${isDraft ? 'HASIL BACA PDF' : 'EDIT REKAP'}</p>
          <h2>${esc(record.jenisDokumen || 'Jenis dokumen tidak terbaca')}${record.nomorPendaftaran ? ` · ${esc(record.nomorPendaftaran)}` : ''}</h2>
          ${record.fileName ? `<p class="modal-file">${esc(record.fileName)}</p>` : ''}
        </div>
        <button class="icon-btn" data-action="close-editor" aria-label="Tutup">×</button>
      </div>
      ${record.isScanned ? `<div class="alert scan"><strong>PDF hasil scan/foto.</strong> Teksnya tidak cukup untuk dibaca otomatis, jadi field tidak diisi pura-pura. Jalankan OCR terlebih dahulu atau isi manual.</div>` : ''}
      ${unread.length ? `<div class="editor-unread"><strong>${unread.length} field tidak terbaca</strong><span>${unread.map(esc).join(' · ')}</span></div>` : ''}
      <form id="editor-form">
        <section class="form-section">
          <div class="form-section-head"><span>01</span><div><h3>Identitas dokumen</h3><p>Jenis, nomor, tanggal, dan status rekap.</p></div></div>
          <div class="form-grid">
            <label class="form-field ${!record.jenisDokumen ? 'is-unread' : ''}"><span>Jenis dokumen${!record.jenisDokumen ? '<em>Tidak terbaca</em>' : ''}</span>
              <select name="jenisDokumen" required>
                <option value="" ${!record.jenisDokumen ? 'selected' : ''}>Tidak terbaca — pilih jenis dokumen</option>
                ${BC_TYPES.map((t) => `<option ${record.jenisDokumen === t ? 'selected' : ''}>${t}</option>`).join('')}
              </select></label>
            ${f('Nomor Pendaftaran', 'nomorPendaftaran', record.nomorPendaftaran, 'required autocomplete="off"')}
            ${f('Nomor Pengajuan', 'nomorPengajuan', record.nomorPengajuan, 'autocomplete="off"')}
            ${f('Tanggal', 'tanggal', record.tanggal, 'type="date"')}
            <label class="form-field"><span>Status</span><select name="status"><option value="" ${!record.status ? 'selected' : ''}>Kosong</option>${STATUSES.map((status) => `<option ${record.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></label>
            ${field('Input date', 'inputDate', record.inputDate, 'type="date"')}
          </div>
        </section>

        <section class="form-section">
          <div class="form-section-head"><span>02</span><div><h3>Pihak dan valuta</h3><p>Pengirim, penerima, valuta, dan kurs bila tercantum.</p></div></div>
          <div class="form-grid">
            ${f('Pengusaha TPB / Pengirim', 'pengirim', record.pengirim)}
            ${f('Penerima barang', 'penerima', record.penerima)}
            ${f('Valuta', 'valuta', record.valuta, 'maxlength="3" placeholder="IDR / USD"')}
            ${field('Kurs', 'kurs', record.kurs ?? '', 'inputmode="decimal" placeholder="Kosong bila tidak ada"')}
          </div>
        </section>

        <section class="form-section">
          <div class="form-section-head"><span>03</span><div><h3>Dokumen pelengkap</h3><p>Nomor invoice, packing list, kontrak, AWB, dan persetujuan TLDDP.</p></div></div>
          <div class="form-grid">
            ${f('Invoice', 'invoice', record.invoice)}
            ${f('Packing List', 'packingList', record.packingList)}
            ${f('Kontrak', 'kontrak', record.kontrak)}
            ${f('AWB', 'awb', record.awb, 'placeholder="Kosong bila tidak ada"')}
            <div class="span-2">${f('Persetujuan TLDDP', 'persetujuanTlddp', record.persetujuanTlddp)}</div>
            <label class="form-field span-2"><span>Notes</span><textarea name="notes" rows="2">${esc(record.notes)}</textarea></label>
            <label class="form-field span-2"><span>Dokumen pelengkap lain <small>satu baris: JENIS | NOMOR | TANGGAL</small></span>
              <textarea name="dokumenLain" rows="4">${esc((record.dokumenLain || []).map((d) => `${d.jenis} | ${d.nomor} | ${d.tanggal || ''}`).join('\n'))}</textarea></label>
          </div>
        </section>


        ${record.diagnostic?.text ? `<details class="diagnostic editor-diagnostic"><summary>Diagnostik teks PDF</summary><p>PDF tidak diunggah. Ringkasan ini bisa disalin untuk memeriksa layout yang gagal.</p><textarea readonly rows="9">${esc(record.diagnostic.text)}</textarea><button type="button" class="btn ghost small" data-action="copy-editor-diagnostic">Salin diagnostik</button></details>` : ''}

        <div class="modal-actions">
          <button type="button" class="btn ghost" data-action="close-editor">Batal</button>
          <button class="btn primary" type="submit">${isDraft ? 'Simpan ke rekap' : 'Simpan perubahan'}</button>
        </div>
      </form>
    </section>
  </div>`;
}

function renderImportPreview() {
  const summary = summarizeImport(importPreview.records, records);
  return `<div class="modal-backdrop" data-action="close-import-backdrop">
    <section class="modal import-modal" role="dialog" aria-modal="true" aria-label="Preview import Excel atau CSV">
      <div class="modal-head">
        <div>
          <p class="eyebrow">IMPORT EXCEL / CSV</p>
          <h2>Preview sebelum disimpan</h2>
          <p class="modal-file">${esc(importPreview.fileName)} · sheet ${esc(importPreview.sheetName)}</p>
        </div>
        <button class="icon-btn" data-action="close-import" aria-label="Tutup">×</button>
      </div>
      <div class="import-stats">
        <div><strong>${fmtNum(summary.total)}</strong><span>baris terbaca</span></div>
        <div><strong>${fmtNum(summary.fresh)}</strong><span>data baru</span></div>
        <div><strong>${fmtNum(summary.duplicates)}</strong><span>kemungkinan duplikat</span></div>
        <div><strong>${fmtNum(importPreview.skippedEmpty)}</strong><span>baris kosong dilewati</span></div>
      </div>
      <p class="import-note">Field yang kosong di file tetap kosong. Website tidak mengisi status, tanggal, valuta, atau data lain dengan tebakan/default.</p>
      <fieldset class="import-choice">
        <legend>Kalau ada duplikat</legend>
        <label>
          <input type="radio" name="import-duplicate-mode" value="replace" ${importPreview.mode === 'replace' ? 'checked' : ''}>
          <span><strong>Ganti data lama</strong><small>Data lama diperbarui memakai baris dari file import.</small></span>
        </label>
        <label>
          <input type="radio" name="import-duplicate-mode" value="add" ${importPreview.mode === 'add' ? 'checked' : ''}>
          <span><strong>Tambah sebagai data terpisah</strong><small>Duplikat tetap disimpan, data lama tidak berubah.</small></span>
        </label>
      </fieldset>
      <div class="modal-actions">
        <button class="btn ghost" data-action="close-import">Batal</button>
        <button class="btn primary" data-action="confirm-import" ${summary.total ? '' : 'disabled'}>Import ${fmtNum(summary.total)} baris</button>
      </div>
    </section>
  </div>`;
}

function renderDetail(r) {
  const docs = [
    ['Invoice', r.invoice], ['Packing List', r.packingList], ['Kontrak', r.kontrak],
    ['AWB', r.awb], ['Persetujuan TLDDP', r.persetujuanTlddp],
  ];
  return `<div class="drawer-backdrop" data-action="close-detail-backdrop">
    <aside class="drawer">
      <div class="modal-head"><div><p class="eyebrow">DETAIL DOKUMEN</p><h2>${esc(r.jenisDokumen || 'Jenis tidak terbaca')} · ${esc(r.nomorPendaftaran || '-')}</h2></div>
      <button class="icon-btn" data-action="close-detail" aria-label="Tutup">×</button></div>
      <div class="detail-hero">
        <span class="status ${statusClass(r.status)}">${esc(statusLabel(r.status))}</span>
        <strong>${esc(r.jenisDokumen || 'BC')} · ${esc(r.nomorPendaftaran || '-')}</strong>
        <span>${fmtDate(r.tanggal)} · ${esc(r.valuta || '-')} ${r.kurs ? `· Kurs ${fmtNum(r.kurs, 2)}` : ''}</span>
      </div>
      <dl class="detail-list">
        <div><dt>Nomor Pengajuan</dt><dd class="mono break">${esc(r.nomorPengajuan || '-')}</dd></div>
        <div><dt>Pengusaha TPB / Pengirim</dt><dd>${esc(r.pengirim || '-')}</dd></div>
        <div><dt>Penerima barang</dt><dd>${esc(r.penerima || '-')}</dd></div>
        <div><dt>Input date</dt><dd>${fmtDate(r.inputDate)}</dd></div>
        <div><dt>File asal</dt><dd>${esc(r.fileName || '-')}</dd></div>
        <div><dt>Notes</dt><dd>${esc(r.notes || '-')}</dd></div>
      </dl>
      <h3>Dokumen pelengkap</h3>
      <div class="doc-list">${docs.map(([k, v]) => `<div><span>${k}</span><strong class="mono break">${esc(v || '-')}</strong></div>`).join('')}</div>
      ${r.dokumenLain?.length ? `<h3>Semua dokumen pelengkap terbaca</h3><div class="doc-list">${r.dokumenLain.map((d) => `<div><span>${esc(d.jenis)}<small>${fmtDate(d.tanggal)}</small></span><strong class="mono break">${esc(d.nomor)}</strong></div>`).join('')}</div>` : ''}
      <div class="modal-actions">
        <button class="btn danger-ghost" data-action="delete" data-id="${r.id}">Hapus</button>
        <button class="btn primary" data-action="edit" data-id="${r.id}">Edit dokumen</button>
      </div>
    </aside>
  </div>`;
}

const MONTHS_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const DAYS_ID = ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
const CHEVRON_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 9.5 5.5 5.5 5.5-5.5"></path></svg>';
const CALENDAR_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="15" rx="3"></rect><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"></path></svg>';

function closeCustomMenus(except = null) {
  document.querySelectorAll('.custom-control.open').forEach((control) => {
    if (control === except) return;
    control.classList.remove('open');
    control.querySelector('.custom-trigger')?.setAttribute('aria-expanded', 'false');
  });
}

function positionCustomMenu(control) {
  const menu = control.querySelector('.custom-menu');
  if (!menu) return;
  const rect = control.getBoundingClientRect();
  const gutter = 12;
  const gap = 8;
  const isDate = control.classList.contains('custom-date');
  const width = Math.min(
    window.innerWidth - gutter * 2,
    isDate ? 292 : Math.max(rect.width, 220),
  );

  menu.classList.remove('align-right', 'open-up');
  menu.style.width = `${width}px`;
  menu.style.maxHeight = '';
  menu.style.left = '0px';
  menu.style.top = '0px';

  const naturalHeight = isDate
    ? menu.scrollHeight
    : Math.min(menu.scrollHeight, 360);
  const spaceBelow = window.innerHeight - rect.bottom - gap - gutter;
  const spaceAbove = rect.top - gap - gutter;
  const openUp = naturalHeight > spaceBelow && spaceAbove > spaceBelow;
  const available = Math.max(160, openUp ? spaceAbove : spaceBelow);
  const height = Math.min(naturalHeight, available);
  const preferredTop = openUp
    ? rect.top - gap - height
    : rect.bottom + gap;
  const top = Math.min(
    Math.max(gutter, preferredTop),
    Math.max(gutter, window.innerHeight - height - gutter),
  );
  const left = Math.min(
    Math.max(gutter, rect.left),
    Math.max(gutter, window.innerWidth - width - gutter),
  );

  menu.classList.toggle('open-up', openUp);
  menu.classList.toggle('align-right', left < rect.left);
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  menu.style.maxHeight = `${height}px`;
}

function toggleCustomMenu(control) {
  const willOpen = !control.classList.contains('open');
  closeCustomMenus(control);
  control.classList.toggle('open', willOpen);
  control.querySelector('.custom-trigger')?.setAttribute('aria-expanded', String(willOpen));
  if (willOpen) positionCustomMenu(control);
}

function makeCustomShell(control, kind, label, icon) {
  const wrapper = document.createElement('span');
  wrapper.className = `custom-control ${kind}`;
  control.before(wrapper);
  wrapper.append(control);
  control.classList.add('native-control-hidden');
  control.tabIndex = -1;
  control.setAttribute('aria-hidden', 'true');
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'custom-trigger';
  trigger.setAttribute('aria-haspopup', kind === 'custom-date' ? 'dialog' : 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.innerHTML = `<span class="custom-value"></span><span class="custom-icon" aria-hidden="true">${icon}</span>`;
  const menu = document.createElement('span');
  menu.className = 'custom-menu';
  wrapper.append(trigger, menu);
  trigger.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    toggleCustomMenu(wrapper);
  });
  menu.addEventListener('click', (event) => event.stopPropagation());
  return { wrapper, trigger, menu, valueEl: trigger.querySelector('.custom-value') };
}

function enhanceSelects() {
  document.querySelectorAll('select:not([data-customized])').forEach((select) => {
    select.dataset.customized = 'true';
    if (select.required) {
      select.dataset.required = 'true';
      select.required = false;
    }
    const { wrapper, menu, valueEl } = makeCustomShell(select, 'custom-select', '', CHEVRON_ICON);
    const sync = () => {
      const selected = select.selectedOptions[0];
      valueEl.textContent = selected?.textContent || 'Pilih';
      valueEl.classList.toggle('is-placeholder', !select.value);
      menu.querySelectorAll('.custom-option').forEach((option) => {
        const active = option.dataset.value === select.value;
        option.classList.toggle('selected', active);
        option.setAttribute('aria-selected', String(active));
      });
    };
    menu.setAttribute('role', 'listbox');
    [...select.options].forEach((option) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'custom-option';
      item.dataset.value = option.value;
      item.setAttribute('role', 'option');
      item.innerHTML = `<span>${esc(option.textContent)}</span><i aria-hidden="true">✓</i>`;
      item.addEventListener('click', (event) => {
        event.preventDefault();
        select.value = option.value;
        sync();
        closeCustomMenus();
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      menu.append(item);
    });
    select.addEventListener('change', sync);
    sync();
    wrapper.dataset.controlName = select.name || select.id || '';
  });
}

function isoDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function enhanceDates() {
  document.querySelectorAll('input[type="date"]:not([data-customized])').forEach((input) => {
    input.dataset.customized = 'true';
    const { wrapper, menu, valueEl } = makeCustomShell(input, 'custom-date', '', CALENDAR_ICON);
    let view = input.value ? new Date(`${input.value}T00:00:00`) : new Date();
    let mode = 'days';
    const syncLabel = () => {
      valueEl.textContent = input.value ? fmtDate(input.value) : 'dd/mm/yyyy';
      valueEl.classList.toggle('is-placeholder', !input.value);
    };
    const choose = (value) => {
      input.value = value;
      if (value) view = new Date(`${value}T00:00:00`);
      syncLabel();
      renderCalendar();
      closeCustomMenus();
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const renderCalendar = () => {
      const year = view.getFullYear();
      const month = view.getMonth();
      if (mode === 'months') {
        menu.innerHTML = `
          <span class="calendar-head">
            <button type="button" data-cal="prev-year" aria-label="Tahun sebelumnya">‹</button>
            <button type="button" class="calendar-title" data-cal="days">${year}</button>
            <button type="button" data-cal="next-year" aria-label="Tahun berikutnya">›</button>
          </span>
          <span class="month-grid">${MONTHS_ID.map((name, i) => `<button type="button" data-month="${i}" class="${i === month ? 'selected' : ''}">${name.slice(0, 3)}</button>`).join('')}</span>`;
      } else {
        const first = new Date(year, month, 1);
        const startOffset = (first.getDay() + 6) % 7;
        const start = new Date(year, month, 1 - startOffset);
        const today = new Date();
        const todayIso = isoDate(today.getFullYear(), today.getMonth(), today.getDate());
        const cells = Array.from({ length: 42 }, (_, i) => {
          const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
          const value = isoDate(date.getFullYear(), date.getMonth(), date.getDate());
          const classes = [
            date.getMonth() !== month ? 'outside' : '',
            value === input.value ? 'selected' : '',
            value === todayIso ? 'today' : '',
          ].filter(Boolean).join(' ');
          return `<button type="button" data-date="${value}" class="${classes}">${date.getDate()}</button>`;
        }).join('');
        menu.innerHTML = `
          <span class="calendar-head">
            <button type="button" data-cal="prev" aria-label="Bulan sebelumnya">‹</button>
            <button type="button" class="calendar-title" data-cal="months">${MONTHS_ID[month]} ${year}</button>
            <button type="button" data-cal="next" aria-label="Bulan berikutnya">›</button>
          </span>
          <span class="calendar-weekdays">${DAYS_ID.map((d) => `<i>${d}</i>`).join('')}</span>
          <span class="calendar-grid">${cells}</span>
          <span class="calendar-foot">
            <button type="button" data-cal="clear">Hapus</button>
            <button type="button" data-cal="today">Hari ini</button>
          </span>`;
      }
      menu.querySelectorAll('[data-cal]').forEach((button) => button.addEventListener('click', (event) => {
        event.preventDefault();
        const action = button.dataset.cal;
        if (action === 'prev') view = new Date(year, month - 1, 1);
        if (action === 'next') view = new Date(year, month + 1, 1);
        if (action === 'prev-year') view = new Date(year - 1, month, 1);
        if (action === 'next-year') view = new Date(year + 1, month, 1);
        if (action === 'months') mode = 'months';
        if (action === 'days') mode = 'days';
        if (action === 'clear') return choose('');
        if (action === 'today') {
          const now = new Date();
          return choose(isoDate(now.getFullYear(), now.getMonth(), now.getDate()));
        }
        renderCalendar();
        positionCustomMenu(wrapper);
      }));
      menu.querySelectorAll('[data-month]').forEach((button) => button.addEventListener('click', (event) => {
        event.preventDefault();
        view = new Date(year, Number(button.dataset.month), 1);
        mode = 'days';
        renderCalendar();
        positionCustomMenu(wrapper);
      }));
      menu.querySelectorAll('[data-date]').forEach((button) => button.addEventListener('click', (event) => {
        event.preventDefault();
        choose(button.dataset.date);
      }));
    };
    syncLabel();
    renderCalendar();
    wrapper.dataset.controlName = input.name || input.id || '';
  });
}

function enhanceControls() {
  enhanceSelects();
  enhanceDates();
}


function bindEvents() {
  enhanceControls();
  const input = document.querySelector('#file-input');
  input?.addEventListener('change', () => handleFiles([...input.files]));
  document.querySelector('#import-input')?.addEventListener('change', (event) => handleImportFile(event.target.files?.[0]));
  const dz = document.querySelector('#dropzone');
  ['dragenter', 'dragover'].forEach((e) => dz?.addEventListener(e, (ev) => { ev.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach((e) => dz?.addEventListener(e, (ev) => { ev.preventDefault(); dz.classList.remove('drag'); }));
  dz?.addEventListener('drop', (ev) => handleFiles([...ev.dataTransfer.files]));
  if (dz && window.matchMedia('(hover: hover) and (pointer: fine)').matches
      && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let parallaxFrame = 0;
    dz.addEventListener('pointermove', (event) => {
      if (parallaxFrame) return;
      parallaxFrame = requestAnimationFrame(() => {
        parallaxFrame = 0;
        const rect = dz.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width - .5) * -14;
        const y = ((event.clientY - rect.top) / rect.height - .5) * -10;
        dz.style.setProperty('--par-x', `${x.toFixed(1)}px`);
        dz.style.setProperty('--par-y', `${y.toFixed(1)}px`);
      });
    });
    dz.addEventListener('pointerleave', () => {
      dz.style.setProperty('--par-x', '0px');
      dz.style.setProperty('--par-y', '0px');
    });
  }

  const bindFilter = (id, key) => document.querySelector(id)?.addEventListener('input', (e) => {
    filters[key] = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const el = document.querySelector(id);
    el?.focus();
    if (pos !== undefined && el?.setSelectionRange) el.setSelectionRange(pos, pos);
  });
  bindFilter('#filter-q', 'q');
  bindFilter('#filter-jenis', 'jenis');
  bindFilter('#filter-status', 'status');
  bindFilter('#filter-from', 'from');
  bindFilter('#filter-to', 'to');

  document.querySelector('#editor-form')?.addEventListener('submit', saveEditor);
}

async function handleFiles(files) {
  const pdfs = files.filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
  if (!pdfs.length) return toast('Upload gagal', 'error', 'Pilih file PDF BC/CEISA dulu ya.');
  const overlay = document.querySelector('#processing');
  const label = document.querySelector('#processing-text');
  overlay.hidden = false;
  const failures = [];
  for (let i = 0; i < pdfs.length; i++) {
    label.textContent = `Membaca PDF ${i + 1}/${pdfs.length}: ${pdfs[i].name}`;
    try {
      const pages = await extractPdfPages(await pdfs[i].arrayBuffer(), pdfjs, {
        standardFontDataUrl: new URL(`${import.meta.env.BASE_URL}standard_fonts/`, window.location.href).href,
        cMapUrl: new URL(`${import.meta.env.BASE_URL}cmaps/`, window.location.href).href,
        cMapPacked: true,
      });
      drafts.unshift(parseCeisaText(pages, pdfs[i].name));
    } catch (error) {
      console.error(error);
      failures.push(pdfs[i].name);
    }
  }
  overlay.hidden = true;
  render();
  document.querySelector('.draft-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const okCount = pdfs.length - failures.length;
  if (okCount && failures.length) toast('Sebagian PDF berhasil dibaca', 'warning', `${okCount} berhasil, ${failures.length} gagal: ${failures.join(', ')}. Periksa hasil lalu simpan.`);
  else if (failures.length) toast('Upload PDF gagal', 'error', `${failures.length} file gagal dibaca: ${failures.join(', ')}. Pastikan PDF berisi teks, bukan hasil scan.`);
  else toast('Upload PDF berhasil', 'success', `${okCount} PDF berhasil dibaca. Periksa hasilnya lalu simpan ke rekap.`);
}

function collectEditor(form) {
  const data = new FormData(form);
  const get = (name) => String(data.get(name) || '').trim();
  const dokumenLain = get('dokumenLain').split('\n').map((line) => {
    const [jenis = '', nomor = '', tanggal = ''] = line.split('|').map((s) => s.trim());
    return { jenis: jenis.toUpperCase(), nomor, tanggal };
  }).filter((d) => d.jenis && d.nomor);
  const { barang: _legacyBarang, totalHarga: _legacyTotal, ...base } = editing.record;
  return {
    ...base,
    jenisDokumen: get('jenisDokumen'), nomorPendaftaran: get('nomorPendaftaran'),
    nomorPengajuan: get('nomorPengajuan'), tanggal: get('tanggal'),
    pengirim: get('pengirim'), penerima: get('penerima'),
    valuta: get('valuta').toUpperCase(), kurs: get('kurs') ? parseNumber(get('kurs')) : '',
    status: get('status'), inputDate: get('inputDate'),
    invoice: get('invoice'), packingList: get('packingList'), kontrak: get('kontrak'),
    awb: get('awb'), persetujuanTlddp: get('persetujuanTlddp'), notes: get('notes'),
    dokumenLain,
    warnings: [], unreadFields: [], isScanned: false, diagnostic: undefined,
  };
}

function saveEditor(event) {
  event.preventDefault();
  const record = collectEditor(event.currentTarget);
  if (!record.jenisDokumen) {
    toast('Belum bisa disimpan', 'warning', 'Pilih jenis dokumen dulu ya.');
    const control = event.currentTarget.querySelector('[name="jenisDokumen"]')?.closest('.custom-control');
    control?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (control) toggleCustomMenu(control);
    return;
  }
  if (editing.kind === 'draft') {
    const dup = duplicateOf(record);
    if (dup && !confirm(`Dokumen ini kemungkinan duplikat dengan ${dup.jenisDokumen} ${dup.nomorPendaftaran}. Tetap simpan sebagai data terpisah?`)) { toast('Penyimpanan dibatalkan', 'warning', `Dokumen kemungkinan duplikat dengan ${dup.jenisDokumen} ${dup.nomorPendaftaran || ''}.`); return; }
    const manual = editing.index < 0;
    records.unshift(record);
    if (editing.index >= 0) drafts.splice(editing.index, 1);
    toast(manual ? 'Input manual berhasil' : 'Dokumen berhasil disimpan', dup ? 'warning' : 'success', `${record.jenisDokumen} ${record.nomorPendaftaran || ''} tersimpan ke rekap.${dup ? ' Catatan: kemungkinan duplikat.' : ''}`);
  } else {
    const dup = duplicateOf(record, record.id);
    if (dup && !confirm(`Nomor ini juga dipakai dokumen ${dup.jenisDokumen} ${dup.nomorPendaftaran}. Tetap simpan perubahan?`)) { toast('Perubahan dibatalkan', 'warning', `Nomor juga dipakai dokumen ${dup.jenisDokumen} ${dup.nomorPendaftaran || ''}.`); return; }
    records = records.map((r) => r.id === record.id ? record : r);
    toast('Perubahan berhasil disimpan', dup ? 'warning' : 'success', `${record.jenisDokumen} ${record.nomorPendaftaran || ''} sudah diperbarui.${dup ? ' Catatan: nomor juga dipakai dokumen lain.' : ''}`);
  }
  editing = null;
  saveRecords();
  render();
}

async function handleImportFile(file) {
  if (!file) return;
  const overlay = document.querySelector('#processing');
  const label = document.querySelector('#processing-text');
  overlay.hidden = false;
  label.textContent = `Membaca file import: ${file.name}`;
  try {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const sheetRows = workbook.SheetNames.map((sheetName) => ({
      sheetName,
      rows: XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
        header: 1,
        defval: '',
        raw: true,
        blankrows: true,
      }),
    }));
    const preferred = sheetRows.find(({ sheetName }) => /it inventory|rekap/i.test(sheetName));
    let parsed = null;
    let chosen = null;
    for (const candidate of [preferred, ...sheetRows].filter(Boolean)) {
      try {
        parsed = parseImportRows(candidate.rows, file.name);
        chosen = candidate;
        break;
      } catch {
        // Try the next sheet; supporting-document sheets do not contain the main header.
      }
    }
    if (!parsed || !chosen) {
      throw new Error('Header IT Inventory tidak ditemukan di file ini.');
    }
    const supporting = sheetRows.find(({ sheetName }) => /dokumen pelengkap/i.test(sheetName));
    if (supporting) attachSupportingRows(parsed.records, supporting.rows);
    importPreview = {
      fileName: file.name,
      sheetName: chosen.sheetName,
      records: parsed.records,
      skippedEmpty: parsed.skippedEmpty,
      mode: 'replace',
    };
    overlay.hidden = true;
    render();
    toast('File import terbaca', 'info', `${parsed.records.length} baris siap diimport. Periksa preview lalu konfirmasi.`);
  } catch (error) {
    console.error(error);
    overlay.hidden = true;
    toast('Import gagal', 'error', error?.message || 'File import gagal dibaca. Pastikan formatnya Excel/CSV dengan header IT Inventory.');
  }
}

function confirmImport() {
  if (!importPreview) return;
  const mode = document.querySelector('input[name="import-duplicate-mode"]:checked')?.value || importPreview.mode;
  let added = 0;
  let replaced = 0;
  importPreview.records.forEach((record) => {
    const duplicate = mode === 'replace' ? findDuplicate(record, records) : null;
    if (duplicate) {
      records = records.map((candidate) => candidate.id === duplicate.id
        ? { ...record, id: duplicate.id }
        : candidate);
      replaced += 1;
    } else {
      records.unshift(record);
      added += 1;
    }
  });
  const skipped = importPreview.skippedEmpty || 0;
  importPreview = null;
  saveRecords();
  render();
  document.querySelector('#panel-dokumen')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  toast('Import berhasil', 'success', `${added} data ditambah, ${replaced} duplikat diganti${skipped ? `, ${skipped} baris kosong dilewati` : ''}.`);
}

function exportExcel() {
  try {
    const list = filteredRecords();
    const wb = createWorkbook(XLSX, list);
    XLSX.writeFile(wb, `rekap-it-inventory-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast(list.length ? 'Export Excel berhasil' : 'Export Excel kosong', list.length ? 'success' : 'warning', `${list.length} dokumen diexport ke Excel.`);
  } catch (error) { console.error(error); toast('Export Excel gagal', 'error', 'File Excel tidak berhasil dibuat. Coba lagi ya.'); }
}

function exportCsv() {
  const rows = exportRows(filteredRecords());
  const headers = Object.keys(rows[0] || {});
  const csv = [headers, ...rows.map((r) => headers.map((h) => r[h]))]
    .map((row) => row.map((v) => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `rekap-it-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast(rows.length ? 'Export CSV berhasil' : 'Export CSV kosong', rows.length ? 'success' : 'warning', `${rows.length} dokumen diexport ke CSV.`);
}

const TOAST_ICONS = { success: '✓', error: '!', warning: '!', info: 'i' };
function toast(title, type = 'success', detail = '') {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const duration = type === 'error' ? 6500 : 4500;
  el.style.setProperty('--toast-duration', `${duration}ms`);
  el.innerHTML = `<span class="toast-icon" aria-hidden="true">${TOAST_ICONS[type] || '✓'}</span>
    <span class="toast-text"><strong>${esc(title)}</strong>${detail ? `<small>${esc(detail)}</small>` : ''}</span>
    <button type="button" class="toast-close" aria-label="Tutup notifikasi">×</button>
    <span class="toast-bar" aria-hidden="true"></span>`;
  toastBox.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const close = () => { el.classList.remove('show'); setTimeout(() => el.remove(), 280); };
  el.querySelector('.toast-close').addEventListener('click', close);
  setTimeout(close, duration);
  while (toastBox.children.length > 3) toastBox.firstElementChild.remove();
}

document.addEventListener('click', (event) => {
  if (!event.target.closest('.custom-control')) closeCustomMenus();
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  const id = target.dataset.id;
  const index = Number(target.dataset.index);

  if (action === 'choose-files') document.querySelector('#file-input')?.click();
  if (action === 'choose-import') document.querySelector('#import-input')?.click();
  if (action === 'close-import' || (action === 'close-import-backdrop' && event.target === target)) { importPreview = null; render(); }
  if (action === 'confirm-import') confirmImport();
  if (action === 'scroll-to') document.querySelector(target.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (action === 'manual-add') {
    editing = { kind: 'draft', index: -1, record: {
      id: crypto.randomUUID(), fileName: 'Input manual', jenisDokumen: '', nomorPengajuan: '',
      nomorPendaftaran: '', tanggal: new Date().toISOString().slice(0, 10), status: 'Not started', notes: '',
      pengirim: '', penerima: '', valuta: 'IDR', kurs: 0, invoice: '', packingList: '',
      kontrak: '', awb: '', persetujuanTlddp: '', dokumenLain: [],
      inputDate: new Date().toISOString().slice(0, 10), warnings: [],
    }};
    render();
  }
  if (action === 'reset-filter') { filters = { q: '', jenis: '', status: '', from: '', to: '' }; render(); }
  if (action === 'clear-drafts') { drafts = []; render(); }
  if (action === 'remove-draft') { drafts.splice(index, 1); render(); toast('Draft dihapus', 'info', 'Hasil baca PDF dibuang dan tidak disimpan.'); }
  if (action === 'save-draft') {
    const draft = drafts[index];
    const dup = duplicateOf(draft);
    if (dup && !confirm(`Dokumen ini kemungkinan duplikat dengan ${dup.jenisDokumen} ${dup.nomorPendaftaran}. Tetap simpan sebagai data terpisah?`)) return;
    const { barang: _b, totalHarga: _t, ...cleanDraft } = draft;
    records.unshift(cleanDraft);
    drafts.splice(index, 1);
    saveRecords(); render(); toast('Dokumen berhasil disimpan', dup ? 'warning' : 'success', `${draft.jenisDokumen} ${draft.nomorPendaftaran || ''} tersimpan ke rekap.${dup ? ' Catatan: kemungkinan duplikat.' : ''}`);
  }
  if (action === 'replace-draft') {
    const draft = drafts[index];
    const dup = duplicateOf(draft);
    if (!dup || !confirm(`Ganti data lama ${dup.jenisDokumen} ${dup.nomorPendaftaran} dengan hasil PDF ini?`)) return;
    const { barang: _b2, totalHarga: _t2, ...cleanDraft2 } = draft;
    records = records.map((r) => r.id === dup.id ? { ...cleanDraft2, id: dup.id } : r);
    drafts.splice(index, 1);
    saveRecords(); render(); toast('Data lama berhasil diganti', 'success', `${draft.jenisDokumen} ${draft.nomorPendaftaran || ''} sudah diperbarui dari hasil PDF.`);
  }
  if (action === 'edit-draft') { editing = { kind: 'draft', index, record: structuredClone(drafts[index]) }; render(); }
  if (action === 'detail') { detailId = id; render(); }
  if (action === 'close-detail' || (action === 'close-detail-backdrop' && event.target === target)) { detailId = null; render(); }
  if (action === 'edit') {
    const record = records.find((r) => r.id === id);
    if (record) { editing = { kind: 'record', record: structuredClone(record) }; detailId = null; render(); }
  }
  if (action === 'delete') {
    const record = records.find((r) => r.id === id);
    if (record && confirm(`Hapus rekap ${record.jenisDokumen} ${record.nomorPendaftaran}?`)) {
      records = records.filter((r) => r.id !== id);
      detailId = null;
      saveRecords(); render(); toast('Dokumen berhasil dihapus', 'success', `${record.jenisDokumen} ${record.nomorPendaftaran || ''} dihapus dari rekap.`);
    }
  }
  if (action === 'close-editor' || (action === 'close-editor-backdrop' && event.target === target)) { editing = null; render(); }
  if (action === 'copy-diagnostic' || action === 'copy-editor-diagnostic') {
    const text = action === 'copy-diagnostic' ? drafts[index]?.diagnostic?.text : editing?.record?.diagnostic?.text;
    if (text) navigator.clipboard.writeText(text).then(() => toast('Diagnostik tersalin', 'success', 'PDF tidak diunggah.')).catch(() => toast('Gagal menyalin otomatis', 'error', 'Blok teks diagnostik lalu salin manual ya.'));
  }
  if (action === 'export-excel') exportExcel();
  if (action === 'export-csv') exportCsv();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (document.querySelector('.custom-control.open')) { closeCustomMenus(); return; }
    editing = null; detailId = null; importPreview = null; render();
  }
});

const repositionOpenMenu = () => {
  const open = document.querySelector('.custom-control.open');
  if (open) positionCustomMenu(open);
};
window.addEventListener('resize', repositionOpenMenu);
window.addEventListener('scroll', repositionOpenMenu, true);

render();
