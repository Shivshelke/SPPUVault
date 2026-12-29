const File = require('../models/File');
const { years, examYear } = require('../utils/catalog');
const escape = value => String(value || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

module.exports = async function patterns(req,res) {
  try {
    const { pattern, session } = req.params;
    const filter = {contentType:'regular',year:{$in:years}};
    if (pattern === '2024') filter.$or=[{pattern},{pattern:{$exists:false}}];
    else if (pattern) filter.pattern=pattern;
    const records = await File.find(filter,'subject originalName branch year pattern uploadDate downloadGate').sort({uploadDate:-1}).lean();
    const files = session ? records.filter(file=>examYear(file)===session) : records;
    const title = session ? `SPPU Engineering Exams • ${session}` : `SPPU ${pattern} Pattern Engineering Resources`;
    const path = session ? '/exams/'+session : '/papers/'+pattern;
    const description = session
      ? 'Exam year is taken from the month and year in the filename. The syllabus pattern is shown separately.'
      : 'Resources are grouped by syllabus pattern. An exam held in 2025 can follow the 2024 syllabus.';
    const links=files.map(file=>{
      const locked=file.downloadGate?.enabled && file.downloadGate.type!=='none';
      const url=locked?'/?q='+encodeURIComponent(file.subject):'/api/view/'+file._id;
      return `<li><a href="${url}">${escape(file.subject)} — ${escape(file.originalName)}</a> · ${escape(file.branch||file.year)} · ${escape(file.pattern || pattern || '2024')} pattern</li>`;
    }).join('');
    let alternative='';
    if (!files.length && pattern) {
      const candidates=await File.find({contentType:'regular',year:{$in:years}},'originalName').lean();
      const count=candidates.filter(f=>examYear(f)===pattern).length;
      if(count) alternative=`<p>Looking for the exam year? <a href="/exams/${pattern}">Browse ${count} ${count===1?"paper":"papers"} from ${pattern} exams →</a></p>`;
    }
    res.set('Cache-Control',files.length?'public, max-age=60, s-maxage=300':'no-store');
    res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title} | SPPUVault</title>
      <meta name="description" content="${description}">
      <link rel="canonical" href="https://sppupyq.live${path}">
      ${files.length?'':'<meta name="robots" content="noindex,follow">'}
      <link rel="stylesheet" href="/css/study.css"></head><body><main>
      <nav><a href="/">← SPPUVault</a><a href="/study">Study tools</a><a href="/articles">Guides</a></nav>
      <header><h1>${title}</h1>${files.length?files.length+(files.length===1?' result · ':' results · '):''}${description}</header>
      <section>${links?'<ol>'+links+'</ol>':`No verified matches yet. ${alternative}<p><a href="/#feedback">Request a paper</a> · <a href="/papers/2024">Browse the 2024 syllabus</a></p>`}</section>
      </main></body></html>`);
  } catch {res.sendStatus(503);}
};
