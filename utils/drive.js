module.exports = function renderDrive(files, getSeoUrl) {
  const esc = (str) => String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const formatBytes = (bytes) => {
    if (!bytes || isNaN(bytes)) return 'PDF';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const groups = new Map();
  for (const f of files) {
    let groupTitle = 'Other Papers';
    if (f.year === 'first') {
      groupTitle = 'First Year (FE) — All Branches';
    } else if (f.year === 'second') {
      groupTitle = `Second Year (SE) — ${f.branch || 'Engineering'}`;
    } else if (f.year === 'third') {
      groupTitle = `Third Year (TE) — ${f.branch || 'Engineering'}`;
    } else if (f.year === 'fourth') {
      groupTitle = `Final Year (BE) — ${f.branch || 'Engineering'}`;
    }
    if (!groups.has(groupTitle)) groups.set(groupTitle, []);
    groups.get(groupTitle).push(f);
  }

  // Sort groups: FE first, then SE sorted by paper count descending, then TE/BE
  const sortedGroups = Array.from(groups.entries()).sort((a, b) => {
    const rank = (t) => t.startsWith('First Year') ? 0 : t.startsWith('Second Year') ? 1 : t.startsWith('Third Year') ? 2 : 3;
    const diff = rank(a[0]) - rank(b[0]);
    if (diff !== 0) return diff;
    return b[1].length - a[1].length;
  });

  return sortedGroups.map(([groupTitle, list]) => {
    const rowsHtml = list.map(f => {
      const subject = f.subject || 'Subject';
      const fileName = f.originalName || `${subject}.pdf`;
      const patternLabel = ['2019','2024','2025'].includes(String(f.pattern)) ? f.pattern+' Pattern' : '2024 Pattern';
      const sizeLabel = formatBytes(f.size);
      const subjUrl = getSeoUrl(f.year || 'first', f.year === 'first' ? 'FE' : (f.branch || 'Computer Engineering'), subject);
      const isGated = f.downloadGate && f.downloadGate.enabled && f.downloadGate.type !== 'none';
      const actionBtn = isGated
        ? `<a href="${esc(subjUrl)}" class="btn-dl" title="Unlock &amp; Download PDF">🔓 Open &amp; Download</a>`
        : `<a href="/api/download/${f._id}" rel="nofollow" class="btn-dl" download title="Direct Download PDF">⬇ Download PDF</a>`;

      return `
          <tr class="paper-row">
            <td class="subj-cell"><a href="${esc(subjUrl)}" class="subj-link">${esc(subject)}</a></td>
            <td class="file-cell">${esc(fileName)}</td>
            <td><span class="pattern-tag">${patternLabel}</span></td>
            <td class="size-cell">${sizeLabel}</td>
            <td style="text-align:center;">
              <div class="row-actions">
                ${actionBtn}
              </div>
            </td>
          </tr>`;
    }).join('');

    return `
  <div class="drive-category-card">
    <div class="category-header">
      <div class="cat-title-wrap">
        <span class="cat-icon">📁</span>
        <h2>${esc(groupTitle)}</h2>
      </div>
      <span class="badge count-badge">${list.length} Official Papers</span>
    </div>
    <div class="papers-table-responsive">
      <table class="drive-table">
        <thead>
          <tr>
            <th>Subject</th>
            <th>Exam Paper / File Name</th>
            <th>Pattern</th>
            <th>Size</th>
            <th style="text-align:center;">Direct Download</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
  </div>`;
  }).join('\n').replace(/>\s+</g, '><');

}
