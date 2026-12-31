const { patterns, examSession } = require('./catalog');

module.exports = function renderCatalog({
  template, files, materials = [], related = [], base, canonicalPath, breadcrumbSchema, year, branch, subject, getSeoUrl, escapeText: esc
}) {
  const url = base + canonicalPath;
  const codes = patterns.filter(code => files.some(f => String(f.pattern) === code));
  const syllabus = codes.length ? codes.join(' & ') + ' Pattern' : '';
  const yearName = { first: 'FE', second: 'SE', third: 'TE', fourth: 'BE' }[year];
  const course = [yearName, branch === 'FE' ? '' : branch].filter(Boolean).join(' ');
  const label = [subject, course].filter(Boolean).join(' — ');
  // Revision sheets share the regular catalog with past exam PDFs.
  const {isRevision, subjectFacts} = require('./catalogFacts');
  const facts = subject && codes.length === 1 ? subjectFacts(files, year) : [];
  const productPaths = materials.map(p => '/product?id=' + encodeURIComponent(p.slug || p._id));
  const papers = files.filter(f => !isRevision(f));
  const notes = files.length - papers.length;
  const title = [!subject && (!branch || branch === 'FE') ? label + ' Engineering Question Papers' : label, papers.length ? 'SPPU PYQ' : 'SPPU revision notes', syllabus].filter(Boolean).join(' | ');
  const count = [
    papers.length && papers.length + (papers.length === 1 ? ' exam paper' : ' exam papers'),
    notes && notes + (notes === 1 ? ' revision resource' : ' revision resources')
  ].filter(Boolean).join(' and ');
  const sessions = [...new Set(papers.map(examSession).filter(Boolean))].sort();
  const marks = f => f.originalName?.match(/[-_ ](\d{2,3})M(?:\.pdf)?$/i)?.[1];
  const totals = [...new Set(papers.map(marks).filter(Boolean))];
  const summary = subject ? [
    sessions.length && sessions.slice(0, 6).join(', '),
    totals.length && totals.join(' / ') + ' marks'
  ].filter(Boolean).join(' · ') : '';
  const description = `SPPU ${label}${syllabus ? ' (' + syllabus + ')' : ''} — ${count}.` +
    (summary ? ' ' + summary + '.' : '');
  // Archive filename references are distinct from syllabus and subject codes.
  const refs = subject ? [...new Set(papers.map(f =>
    /^(?:FE|SE|TE|BE)-20\d{2}-[a-z]{3}-20\d{2}-(\d{4}-\d{2,4})(?=-)/i.exec(f.originalName || '')?.[1]
  ).filter(Boolean))] : [];
  const details = refs.length ? description + ' Paper ref. ' + refs.slice(0, 3).join(', ') + '.' : description;
  const searchDescription = [details, ...facts, subject && papers.length && 'Free PYQs without login',
    subject && materials.length && 'Related premium study materials'].filter(Boolean).join(' · ');
  const relatedLinks = [...related.map(r => r.path), ...productPaths].map(path => base + path);
  const faq = [
    [`Which syllabus patterns are available for ${label}?`, syllabus || 'Check the syllabus printed on each paper.'],
    [`Which resources are available for ${label}?`, `The archive lists ${count}. ${summary || 'Choose a PDF to view its details.'}`]
  ];
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      breadcrumbSchema,
      { '@type': 'CollectionPage', url, name: title, description: searchDescription, about: label,
        ...(subject && { mainEntity: { '@type': 'ItemList', numberOfItems: files.length,
          itemListElement: files.map((f, i) => ({ '@type': 'ListItem', position: i + 1, name: f.originalName || subject })) } }),
        ...(relatedLinks.length && { relatedLink: relatedLinks }),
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
    const details = [file.subjectCode, isRevision(file) ? 'Revision' : examSession(file), file.examType,
      marks(file) && marks(file) + ' marks',
      file.pattern && file.pattern + ' Pattern'].filter(Boolean).map(esc).join(' · ');
    const name = esc(file.originalName || file.subject);
    const link = file.downloadGate?.enabled ? name : `<a href="/api/download/${esc(file._id)}" rel="nofollow">${name}</a>`;
    return `<li>${link} — ${details}</li>`;
  }) : [...links.values()].sort().map(link => `<li>${link}</li>`);
  const parents = breadcrumbSchema.itemListElement.slice(0, -1)
    .map(item => `<a href="${esc(item.item)}">${esc(item.name)}</a>`).join(' / ');
  const resources = materials.length ? `<details><summary>Study materials for ${esc(course)}</summary><ul>
    ${materials.map(p => `<li><a href="/product?id=${encodeURIComponent(p.slug || p._id)}">${esc(p.title)}</a></li>`).join('')}
  </ul></details>` : '';
  const siblings = related.length ? `<details><summary>Related subjects in ${esc(course)}</summary><ul>
    ${related.map(({name,path}) => `<li><a href="${esc(path)}">${esc(name)}</a></li>`).join('')}
  </ul></details>` : '';
  const content = `<div id="seo-crawler-content" class="container" style="max-width:800px;line-height:1.8" data-pattern="${codes.length === 1 ? codes[0] : ''}">
    <nav aria-label="Breadcrumb">${parents} / ${esc(subject || course)}</nav>
    <h2 style="font-size:2rem;margin-bottom:1rem;color:var(--accent)">${esc(label)}</h2>
    <p>${esc(description)}</p>
    <ul style="padding-left:1.5rem;overflow-wrap:anywhere">${rows.join('')}</ul>${subject && resources ? '<noscript>' + resources + '</noscript>' : resources}${siblings}
  </div>`;
  const meta = {
    title, description: searchDescription, 'og:title': title, 'twitter:title': title,
    'og:description': searchDescription, 'twitter:description': searchDescription,
    'og:url': url, 'twitter:url': url, 'og:image:alt': title, 'twitter:image:alt': title,
    keywords: [subject, course, 'SPPU PYQ', ...codes.map(c => c + ' Pattern question papers')].filter(Boolean).join(', ')
  };
  // Reuse the existing grid. The client replaces these anchors with the same golden cards.
  if (subject && materials.length) {
    const anchors = materials.map((p,i) => `<a href="${productPaths[i]}">${esc(p.title)}</a>`).join('');
    template = template.replace(/(<section id="premiumRelated"[^>]*>\s*<h3>[^<]*<\/h3>\s*<div [^>]*>)/,
      (_, grid) => grid + anchors);
  }
  return template
    .replace(/<title>.*?<\/title>/, () => `<title>${esc(title)}</title>`)
    .replace(/(<meta (?:name|property)="([^"]+)"\s+content=")[^"]*"/g,
      (tag, start, key) => Object.hasOwn(meta, key) ? start + esc(meta[key]) + '"' : tag)
    .replace(/<link rel="canonical"[^>]*>/, () => `<link rel="canonical" href="${esc(url)}" />`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,
      () => `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>`)
    .replace(/<h1>.*?<\/h1>/, () => `<h1>SPPU ${esc(subject || course)} <span class="accent">${papers.length ? 'PYQs' : 'Revision notes'} ${esc(syllabus)}</span></h1>`)
    .replace(/<p class="hero-sub">.*?<\/p>/, () => `<p class="hero-sub">${esc(description)}</p>`)
    .replace(/(<div class="faq-grid"[^>]*>)[\s\S]*?<\/div>/, (_, start) => start +
      faq.map(([q, a]) => `<details class="faq-item"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('') + '</div>')
    .replace('<div id="seo-crawler-content" class="seo-crawler-container"></div>', '')
    .replace(/(<section [^>]*id="about-portal"[^>]*>)[\s\S]*?<\/section>/, (_, section) => section + content + '</section>');
};
