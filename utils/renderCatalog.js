const { patterns, examYear } = require('./catalog');

module.exports = function renderCatalog({
  template, files, base, canonicalPath, breadcrumbSchema, year, branch, subject, getSeoUrl, escapeText: esc
}) {
  const url = base + canonicalPath;
  const codes = patterns.filter(code => files.some(f => String(f.pattern) === code));
  const syllabus = codes.length ? codes.join(' & ') + ' Pattern' : '';
  const yearName = { first: 'FE', second: 'SE', third: 'TE', fourth: 'BE' }[year];
  const course = [yearName, branch === 'FE' ? '' : branch].filter(Boolean).join(' ');
  const label = [subject, course].filter(Boolean).join(' — ');
  const title = [label, 'SPPU PYQ', syllabus].filter(Boolean).join(' | ');
  const count = files.length + (files.length === 1 ? ' paper' : ' papers');
  const description = `Download SPPU ${label} previous year question papers${syllabus ? ' (' + syllabus + ')' : ''}. Browse ${count} by exam session in PDF format.`;
  const faq = [
    [`Which syllabus patterns are available for ${label}?`, syllabus || 'Check the syllabus printed on each paper.'],
    [`How many question papers are available for ${label}?`, `The archive lists ${count}. Choose an exam session to preview or download a PDF.`]
  ];
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      breadcrumbSchema,
      { '@type': 'CollectionPage', url, name: title, description, about: subject || course,
        isPartOf: { '@id': base + '/#website' } },
      { '@type': 'FAQPage', '@id': url + '#faq', mainEntity: faq.map(([name, text]) => ({
        '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text }
      })) }
    ]
  };
  const links = new Map();
  if (!subject) {
    for (const file of files) {
      const name = branch ? file.subject : file.branch;
      if (!name) continue;
      const path = getSeoUrl(year, branch || file.branch, branch ? name : null);
      links.set(path, `<a href="${path}">${esc(name)}</a>`);
    }
  }
  const rows = subject ? files.map(file => {
    const details = [file.subjectCode, file.session || examYear(file), file.examType,
      file.pattern && file.pattern + ' Pattern'].filter(Boolean).map(esc).join(' · ');
    const name = esc(file.originalName || file.subject);
    const link = file.downloadGate?.enabled ? name : `<a href="/api/download/${esc(file._id)}">${name}</a>`;
    return `<li>${link} — ${details}</li>`;
  }) : [...links.values()].sort().map(link => `<li>${link}</li>`);
  const parents = breadcrumbSchema.itemListElement.slice(0, -1)
    .map(item => `<a href="${esc(item.item)}">${esc(item.name)}</a>`).join(' / ');
  const content = `<details id="seo-crawler-content" class="seo-crawler-container" data-pattern="${codes.length === 1 ? codes[0] : ''}">
    <summary>${esc(label)} · ${count}</summary><nav aria-label="Breadcrumb">${parents} / ${esc(subject || course)}</nav>
    <ul style="overflow-wrap:anywhere">${rows.join('')}</ul></details>`;
  const meta = {
    title, description, 'og:title': title, 'twitter:title': title,
    'og:description': description, 'twitter:description': description,
    'og:url': url, 'twitter:url': url, 'og:image:alt': title, 'twitter:image:alt': title,
    keywords: [subject, course, 'SPPU PYQ', ...codes.map(c => c + ' Pattern question papers')].filter(Boolean).join(', ')
  };
  return template
    .replace(/<title>.*?<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/(<meta (?:name|property)="([^"]+)"\s+content=")[^"]*"/g,
      (tag, start, key) => Object.hasOwn(meta, key) ? start + esc(meta[key]) + '"' : tag)
    .replace(/<link rel="canonical"[^>]*>/, () => `<link rel="canonical" href="${esc(url)}" />`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      () => `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`)
    .replace(/<h1>.*?<\/h1>/, () => `<h1>SPPU ${esc(subject || course)} <span class="accent">PYQs ${esc(syllabus)}</span></h1>`)
    .replace(/<p class="hero-sub">.*?<\/p>/, () => `<p class="hero-sub">${esc(description)}</p>`)
    .replace(/(<div class="faq-grid"[^>]*>)[\s\S]*?<\/div>/, (_, start) => start +
      faq.map(([q, a]) => `<details class="faq-item"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('') + '</div>')
    .replace('<div id="seo-crawler-content" class="seo-crawler-container"></div>', () => content);
};
