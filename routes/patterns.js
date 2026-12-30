const File = require('../models/File');
const { getSeoUrl, years, examYear, examSession, pageSize, archivePath } = require('../utils/catalog');
const escape = value => String(value || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

module.exports = async function patterns(req,res) {
  try {
    const { pattern, session } = req.params;
    const filter = {contentType:'regular',year:{$in:years}};
    if (pattern === '2024') filter.$or=[{pattern},{pattern:{$exists:false}}];
    else if (pattern) filter.pattern=pattern;
    const page = Math.min(1000, Math.max(1,parseInt(req.query?.page,10)||1));
    const size = pageSize;
    if(session) filter.originalName=new RegExp('^(FE|SE|TE|BE)[-_ ](2019|2024|2025)[-_ ](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[-_ ]'+session+'(?=[-_ ])','i');
    const records = await File.find(filter,'subject originalName branch year pattern uploadDate downloadGate').sort({uploadDate:-1,_id:-1}).skip((page-1)*size).limit(size+1).lean();
    const more=records.length>size;
    if(more) records.pop();
    const files = session ? records.filter(file=>examYear(file)===session) : records;
    const title = session ? `SPPU Engineering Exams • ${session}` : `SPPU ${pattern} Pattern Engineering Resources`;
    const root = session ? '/exams/'+session : '/papers/'+pattern;
    const path = archivePath(root,page);
    const canonical = 'https://sppupyq.live' + path;
    const suffix = page > 1 ? ' — Page ' + page : '';
    const seoTitle = title + suffix + ' | SPPUVault';
    const summary = (session ? 'Browse SPPU engineering question papers from ' + session
      : 'Browse SPPU engineering question papers for the ' + pattern + ' syllabus') +
      (page > 1 ? ', page ' + page : '') + '. Find PDFs by subject, branch and exam session.';
    const schema = {
      '@context':'https://schema.org', '@type':'CollectionPage', url:canonical,
      name:seoTitle, description:summary,
      breadcrumb:{'@type':'BreadcrumbList',itemListElement:[
        {'@type':'ListItem',position:1,name:'SPPUVault',item:'https://sppupyq.live/'},
        {'@type':'ListItem',position:2,name:title,item:'https://sppupyq.live'+root},
        ...(page>1 ? [{'@type':'ListItem',position:3,name:'Page '+page,item:canonical}] : [])
      ]}
    };
    const description = session
      ? 'Exam year is taken from the month and year in the filename. The syllabus pattern is shown separately.'
      : 'Resources are grouped by syllabus pattern. An exam held in 2025 can follow the 2024 syllabus.';
    const links=files.map(file=>{
      const sitting = examSession(file);
      const kind = (file.originalName || '').match(/[-_ ](in|end)[-_ ]?sem(?:ester)?(?:\.pdf)?$/i);
      const detail = sitting && file.subject
        ? [file.originalName.slice(0,2), sitting, kind && (kind[1].toLowerCase()==='in'?'Insem':'Endsem')].filter(Boolean).join(' · ')
        : file.originalName;
      const locked=file.downloadGate?.enabled && file.downloadGate.type!=='none';
      const url=locked?'/?q='+encodeURIComponent(file.subject):'/api/view/'+file._id;
      const branch = escape(file.branch || file.year);
      const subjectPath = file.subject && (file.year === 'first' || file.branch) &&
        getSeoUrl(file.year, file.branch, file.subject);
      const source = subjectPath ? `<a style="color:inherit;text-decoration:none" href="${subjectPath}" aria-label="${escape(file.subject)} — ${branch}">${branch}</a>` : branch;
      return `<li><a href="${url}">${escape(file.subject)} — ${escape(detail)}</a> · ${source} · ${escape(file.pattern || pattern || '2024')} pattern</li>`;
    }).join('');
    let alternative='';
    if (!files.length && pattern && page===1) {
      const count=await File.countDocuments({contentType:'regular',year:{$in:years},originalName:new RegExp('^(FE|SE|TE|BE)[-_ ](2019|2024|2025)[-_ ](Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[-_ ]'+pattern+'(?=[-_ ])','i')});
      if(count) alternative=`<p>Looking for the exam year? <a href="/exams/${pattern}">Browse ${count} ${count===1?"paper":"papers"} from ${pattern} exams →</a></p>`;
    }
    res.set('Cache-Control',files.length?'public, max-age=60, s-maxage=300':'no-store');
    res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${seoTitle}</title>
      <meta name="description" content="${summary}">
      <link rel="canonical" href="${canonical}">
      <meta property="og:url" content="${canonical}">
      <meta property="og:title" content="${seoTitle}">
      <meta property="og:description" content="${summary}">
      ${files.length ? '<script type="application/ld+json">'+JSON.stringify(schema)+'</script>' : ''}
      <meta property="og:type" content="website">
      ${files.length?'':'<meta name="robots" content="noindex,follow">'}
      <link rel="stylesheet" href="/css/study.css"></head><body><main>
      <nav><a href="/">← SPPUVault</a><a href="/study">Study tools</a><a href="/articles">Guides</a></nav>
      <header><h1>${title}</h1>${files.length?files.length+(files.length===1?' result · ':' results · '):''}${description}</header>
      <section>${links?'<ol>'+links+'</ol>':`No verified matches yet. ${alternative}<p><a href="/#feedback">Request a paper</a> · <a href="/papers/2024">Browse the 2024 syllabus</a></p>`}</section>
      <nav>${page>1?'<a href="'+archivePath(root,page-1)+'">← Previous</a>':''} ${more?'<a href="'+archivePath(root,page+1)+'">Next →</a>':''}</nav>
      </main></body></html>`);
  } catch {res.sendStatus(503);}
};
