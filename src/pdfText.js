export async function extractPdfPages(arrayBuffer, pdfjs, options = {}) {
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(arrayBuffer), ...options });
  const pdf = await loadingTask.promise;
  const pages = [];
  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    const rows = new Map();
    for (const item of content.items) {
      if (!item.str?.trim()) continue;
      const x = item.transform[4];
      const y = Math.round(item.transform[5] / 2) * 2;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ x, text: item.str.trim(), width: item.width || 0 });
    }
    const lines = [...rows.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, parts]) => {
        parts.sort((a, b) => a.x - b.x);
        let line = '';
        let lastEnd = null;
        for (const part of parts) {
          if (lastEnd !== null) {
            const gap = part.x - lastEnd;
            line += gap > 18 ? '   ' : ' ';
          }
          line += part.text;
          lastEnd = part.x + part.width;
        }
        return line.replace(/\s+/g, ' ').trim();
      })
      .filter(Boolean);
    pages.push({ pageNo, lines, text: lines.join('\n') });
  }
  await pdf.destroy();
  return pages;
}
