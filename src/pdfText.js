function normalizeItemText(value = '') {
  return String(value)
    .normalize('NFKC')
    .replace(/[\u00a0\u2007\u202f]/g, ' ')
    .replace(/[‐‑‒–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function joinParts(parts) {
  let line = '';
  let lastEnd = null;
  for (const part of parts) {
    if (lastEnd !== null) {
      const gap = part.x - lastEnd;
      // Keep a visible column gap in diagnostics, but parser normalization
      // collapses it. A tiny/negative gap usually means split glyphs/words.
      line += gap > 18 ? '   ' : gap > 1.5 ? ' ' : '';
    }
    line += part.text;
    lastEnd = Math.max(lastEnd ?? -Infinity, part.x + (part.width || 0));
  }
  return normalizeItemText(line);
}

export async function extractPdfPages(arrayBuffer, pdfjs, options = {}) {
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer), ...options });
  const pdf = await loadingTask.promise;
  const pages = [];
  try {
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const items = content.items
        .filter((item) => typeof item.str === 'string' && normalizeItemText(item.str))
        .map((item) => ({
          text: normalizeItemText(item.str),
          x: Number(item.transform?.[4]) || 0,
          y: Number(item.transform?.[5]) || 0,
          width: Number(item.width) || 0,
          height: Math.abs(Number(item.height) || Number(item.transform?.[3]) || 10),
          fontName: item.fontName || '',
          hasEOL: Boolean(item.hasEOL),
        }));

      // Cluster by baseline with a tolerance based on font height. The old
      // fixed 2pt bucket could split labels and values in browser PDFs whose
      // baselines differ by a fraction of a point across columns.
      const rows = [];
      for (const item of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) {
        const tolerance = Math.max(2.5, Math.min(6, item.height * 0.45));
        let row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= tolerance);
        if (!row) {
          row = { y: item.y, items: [] };
          rows.push(row);
        }
        row.items.push(item);
        // Weighted baseline keeps the row stable without drifting into the
        // next printed line.
        row.y = (row.y * (row.items.length - 1) + item.y) / row.items.length;
      }
      const lineObjects = rows
        .sort((a, b) => b.y - a.y)
        .map((row) => {
          const parts = row.items.sort((a, b) => a.x - b.x);
          return { y: row.y, parts, text: joinParts(parts) };
        })
        .filter((line) => line.text);
      const lines = lineObjects.map((line) => line.text);
      const text = lines.join('\n');
      pages.push({
        pageNo,
        lines,
        lineObjects,
        items,
        text,
        textLength: text.replace(/\s/g, '').length,
        itemCount: items.length,
      });
    }
  } finally {
    await pdf.destroy();
  }
  return pages;
}
