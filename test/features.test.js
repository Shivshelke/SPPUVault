const test = require('node:test');
const assert = require('node:assert/strict');
const File = require('../models/File');
const patterns = require('../routes/patterns');
const {cleanQuery} = require('../utils/insights');

test('suggest a configured subject on typos and abbreviations', async () => {
  const {suggest}=await import('../public/js/search-helper.js');
  const config={second:{branches:['Computer Engineering'],subjects:{CE:['Data Structures Algorithms']}}};
  assert.equal(suggest('compter',config),'Computer Engineering');
  assert.equal(suggest('DSA',config),'Data Structures Algorithms');
  assert.equal(suggest('random',config),'');
});

test('omit contact details from aggregated missing-subject counts', () => {
  assert.equal(cleanQuery(' Math '),'math');
  assert.equal(cleanQuery('a@b.com'),'');
  assert.equal(cleanQuery('9876543210'),'');
});

test('pattern pages filter by syllabus, escape names and keep empty pages out of search', async t=>{
  t.mock.method(File,'countDocuments',async()=>0);
  let docs=[];
  t.mock.method(File,'find',filter=>{
    if (filter.pattern) assert.equal(filter.pattern,'2025');
    assert.equal(filter.contentType,'regular');
    return {sort(){return this;},skip(){return this;},limit(){return this;},lean:async()=>docs};
  });
  const req={params:{pattern:'2025'}};
  const res={set(){},type(){return this;},send(value){this.html=value;}};
  await patterns(req,res);
  assert.match(res.html,/noindex/);
  docs=[{subject:'A & B',originalName:'<Test>',downloadGate:{enabled:true,type:'link'}}];
  await patterns(req,res);
  assert.match(res.html,/A &amp; B/);
  assert.match(res.html,/&lt;Test&gt;/);
  assert.doesNotMatch(res.html,/noindex|api\/view/);
});

test('exam years never replace syllabus patterns or include other courses',()=>{
  const {examYear,catalogLinks}=require('../utils/catalog');
  const p={year:'first',pattern:'2024',originalName:'FE-2024-Oct-2025-6581-Maths.pdf'};
  assert.equal(examYear(p),'2025');
  assert.equal(examYear({originalName:'2025 Pattern Notes.pdf'}),undefined);
  const links=catalogLinks([p,p,{year:'bsc_cs',pattern:'2019'}]);
  assert.match(links,/papers\/2024/);
  assert.match(links,/exams\/2025/);
  assert.doesNotMatch(links,/papers\/2025|papers\/2019/);
  assert.match(catalogLinks([{year:'first',pattern:'2019'}]),/papers\/2019/);
});

test('empty syllabus page suggests matching exam sessions separately', async t=>{
  t.mock.method(File,'countDocuments',async()=>1);
  t.mock.method(File,'find',filter=>({sort(){return this;},skip(){return this;},limit(){return this;},lean:async()=>filter.pattern?[]:[
    {originalName:'SE-2024-Nov-2025-6582-DSA'}, {originalName:'SE-2024-Nov-2024-6351-DSA'}
  ]}));
  const res={set(){},type(){return this;},send(value){this.html=value;}};
  await patterns({params:{pattern:'2025'}},res);
  assert.match(res.html,/noindex/);
  assert.match(res.html,/Browse 1 paper from 2025/);
  await patterns({params:{session:'2025'}},res);
  assert.match(res.html,/6582-DSA/);
  assert.doesNotMatch(res.html,/6351-DSA/);
});

test('AI model check makes no generation request', async t=>{
  const ai=require('../utils/studyAI');
  const saved=process.env.GEMINI_API_KEY;
  t.after(()=>{if(saved===undefined) delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=saved;});
  process.env.GEMINI_API_KEY='mock';
  t.mock.method(global,'fetch',async(url,opts)=>{
    assert.equal(opts.body,undefined);
    assert.ok(!url.includes(':generateContent'));
    return Response.json({supportedGenerationMethods:['generateContent']});
  });
  const result=await ai.check({}, {set(){},json:data=>data});
  assert.match(result.status,/accessible/);
});

test('admin pattern correction rejects exam dates and stale edits', async t=>{
  const router=require('../routes/admin');
  const handler=router.stack.find(layer=>layer.route?.path==='/files/:id/pattern').route.stack[0].handle;
  const id='a'.repeat(24);
  const req={params:{id},body:{previous:'2024',pattern:'Oct-2025'}};
  const res={sendStatus:code=>code,json:data=>data};
  assert.equal(await handler(req,res),400);
  req.body.pattern='2019';
  const update=t.mock.method(File,'findOneAndUpdate',async()=>null);
  assert.equal(await handler(req,res),409);
  const [filter,change]=update.mock.calls[0].arguments;
  assert.equal(filter._id,id);
  assert.equal(filter.contentType,'regular');
  assert.equal(filter.$or[0].pattern,'2024');
  assert.equal(change.$set.pattern,'2019');
});

test('Premium AI generation returns the provider text with the configured request',async t=>{
  const ai=require('../utils/studyAI');
  const body={contents:[{parts:[{text:'Explain a queue'}]}]};
  t.mock.method(global,'fetch',async(url,options)=>{
    assert.match(url,/:generateContent$/);
    assert.deepEqual(JSON.parse(options.body),body);
    return Response.json({candidates:[{content:{parts:[{text:'First in, first out.'}]}}]});
  });
  assert.equal(await ai.generate(body),'First in, first out.');
});

test('archive pagination has distinct metadata and canonical navigation',async t=>{
  const rows=Array(61).fill({year:'second',branch:'Chemical Engineering',subject:'Maths',originalName:'SE-2019-Nov-2024-Maths.pdf'});
  t.mock.method(File,'find',()=>({sort(){return this;},skip(n){this.n=n;return this;},
    limit(){return this;},lean(){return rows.slice(this.n);}}));
  for(const [params,path] of [[{pattern:'2019'},'/papers/2019'],[{session:'2024'},'/exams/2024']]){
    const res={set(){},type(){return this;},send(html){this.html=html;}};
    await patterns({params,query:{page:2}},res);
    const url='https://sppupyq.live'+path+'?page=2';
    assert.ok(res.html.includes('rel="canonical" href="'+url+'"'));
    assert.match(res.html,/<title>[^<]+Page 2/);
    assert.ok(res.html.includes('href="/second-year-chemical-engineering/maths"'));
    assert.match(res.html,/name="description" content="[^"]+page 2/);
    assert.ok(res.html.includes('href="'+path+'">← Previous'));
    const schema=JSON.parse(res.html.split('application/ld+json">')[1].split('</script>')[0]);
    assert.equal(schema.breadcrumb.itemListElement[2].item,url);
  }
});

test('student search expands common names and scopes year searches',()=>{
  const search=require('../utils/paperSearch');
  const regex=q=>search(q).at(-1).$or[1].subject;
  for(const [term,title] of Object.entries({DSA:'Data Structures and Algorithms',dbms:'Data Base Management Systems',oop:'Object-Oriented Programming',toc:'Theory of Computation',cn:'Computer Networks',M1:'Engineering Mathematics I',M2:'Mathematics-II',M3:'Maths 3'})){
    assert.match(title,regex(term));
  }
  assert.doesNotMatch('Mathematics III',regex('M1'));
  assert.deepEqual(search('SE Computer')[0],{year:'second'});
  assert.match('Computer Engineering',search('SE Computer')[1].$or[2].branch);
  assert.doesNotMatch('Maths',regex('.*'));
});

test('reviewed subject spellings share URLs only within their course',()=>{
  const {getSeoUrl}=require('../utils/catalog');
  const {subjectFilter}=require('../utils/subjects');
  const a='Fundamentals Of Data Structure (210242)';
  const b='Fundamentals Of Data Structures (210242)';
  const course=['second','Computer Engineering'];
  assert.equal(getSeoUrl(...course,a),getSeoUrl(...course,b));
  assert.deepEqual(subjectFilter(...course,b).$in,[b,a]);
  assert.notEqual(getSeoUrl('second','IT',a),getSeoUrl('second','IT',b));
  for(const [year,branch,primary,...aliases] of require('../utils/subjectAliases.json')){
    for(const alias of aliases){
      assert.equal(getSeoUrl(year,branch,alias),getSeoUrl(year,branch,primary));
      assert.equal(alias.match(/\(\w+\)$/)[0],primary.match(/\(\w+\)$/)[0]);
    }
  }
});
