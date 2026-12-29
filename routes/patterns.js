const File = require('../models/File');
const escape = value => String(value || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

module.exports = async function patterns(req,res) {
  try {
    const pattern=req.params.pattern;
    const filter={contentType:'regular',year:{$in:['first','second','third','fourth']},pattern};
    if(pattern==='2024') {
      delete filter.pattern;
      filter.$or=[{pattern},{pattern:{$exists:false}}];
    }
    const files=await File.find(filter,'subject originalName branch year uploadDate downloadGate').sort({uploadDate:-1}).lean();
    const title='SPPU '+pattern+' Pattern Engineering Question Papers';
    const links=files.map(file=>{
      const locked=file.downloadGate?.enabled && file.downloadGate.type!=='none';
      const url=locked?'/?q='+encodeURIComponent(file.subject):'/api/view/'+file._id;
      return `<li><a href="${url}">${escape(file.subject)} — ${escape(file.originalName)}</a> · ${escape(file.branch||file.year)}</li>`;
    }).join('');
    res.set('Cache-Control','public, max-age=60, s-maxage=300');
    res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title} | SPPUVault</title>
      <meta name="description" content="Browse ${files.length} papers tagged with the SPPU ${pattern} syllabus pattern, grouped in upload order.">
      <link rel="canonical" href="https://sppupyq.live/papers/${pattern}">
      ${files.length?'':'<meta name="robots" content="noindex,follow">'}
      <link rel="stylesheet" href="/css/study.css"></head><body><main>
      <nav><a href="/">← SPPUVault</a><a href="/study">Study tools</a><a href="/articles">Guides</a></nav>
      <header><h1>${title}</h1>${files.length} papers · Filtered by syllabus pattern, not exam date.</header>
      <section>${links?'<ol>'+links+'</ol>':'No papers have been tagged with this pattern yet. <a href="/#feedback">Request a paper</a>.'}</section>
      </main></body></html>`);
  } catch {res.sendStatus(503);}
};
