const test = require('node:test');
const assert = require('node:assert/strict');
const {publicProduct,related} = require('../utils/marketSeo');
const {preview} = require('../utils/marketPreview');
const p = {_id:'abc',isPublished:true,subject:'Calculus',title:'Calculus – Solved Paper (Nov 2025)',
  year:'second',branch:'IT',contentType:'solved',pdfUrl:'https://example.org/full.pdf',premiumKey:'private'};
const file = {...p,pattern:'2024', originalName:'SE-2024-Nov-2025-Exam'};
test('product allowlist does not serialize storage metadata', () => {
  const safe = publicProduct({...p,previewUrl:p.pdfUrl,thumbnailUrl:p.pdfUrl,description:p.pdfUrl});
  assert.doesNotMatch(JSON.stringify(safe), /example.org|pdfUrl|premiumKey|private/);
  assert.notEqual(safe.seoTitle,publicProduct({...p,branch:'CE'}).seoTitle);
});
test('related papers require unambiguous pattern, session and exact subject', () => {
  assert.equal(related(Array.from({length:5},(_,i)=>({...p,_id:String(i)})),[file],file).length,4);
  for (const patch of [{subject:'Calculus II'},{branch:'CE'},{year:'first'},{isPublished:false},
    {contentType:'unknown'},{pattern:'2019'},{title:'Calculus (May 2025)'}])
    assert.deepEqual(related([{...p,...patch}],[file],file),[]);
  assert.deepEqual(related([p],[file,{...file,pattern:'2019'}],file),[]);
});
test('preview rejects arbitrary hosts, documents and non-first pages',async () => {
  for (const previewUrl of [p.pdfUrl,'https://res.cloudinary.com/a/image/upload/pg_2/a.jpg',
    'https://res.cloudinary.com/a/image/upload/pg_1/a.pdf'])
    await assert.rejects(preview({previewUrl},{}));
});
test('preview accepts chunked images but rejects oversized and PDF bodies',async t => {
  const product = {previewUrl:'https://i.postimg.cc/sample.jpg'};
  let body = Buffer.from('ffd8ffe0','hex');
  t.mock.method(global,'fetch',async()=>new Response(body));
  let sent;
  const res = {set(){return this},type(){return this},send(data){sent=data}};
  await preview(product,res);
  assert.deepEqual(sent,body);
  body = Buffer.from('%PDF-local');
  await assert.rejects(preview(product,res),/Invalid preview/);
  body = Buffer.alloc(4*1024*1024+1);
  await assert.rejects(preview(product,res),/Preview too large/);
});
test('FE maths titles distinguish I from II and support missing Micro subjects',()=>{
  const f = {...file,year:'first',branch:'FE',subject:'Engineering Mathematics – II'};
  const maths = {...p,year:'first',branch:'FE',subject:'Engineering Mathematics',title:'Engineering Mathematics-II – Solved Paper (Nov 2025)'};
  const micro = {...maths,_id:'m',subject:null,contentType:'micro',title:'Engineering Mathematics-II — Most Probable Questions Micro (FE, Sem II)'};
  const wrong = {...maths,_id:'w',title:'Engineering Mathematics-I – Solved Paper (Nov 2025)'};
  assert.deepEqual(related([wrong,maths,micro,micro],[f],f).map(x=>x._id),['abc','m']);
});
test('all years allow subject uploads with matching pattern and avoid ambiguous editions',()=>{
  for(const year of ['first','second','third','fourth']){
    const f = {...file,year};
    const files = [f,{...f,pattern:'2019'}];
    const notes = {...p,year,contentType:'notes',title:'Unit 1'};
    assert.deepEqual(related([notes],files,f),[]);
    assert.equal(related([{...notes,pattern:'2024'}],files,f).length,1);
    assert.deepEqual(related([{...notes,description:'2019 Pattern'}],files,f),[]);
    assert.deepEqual(related([{...notes,isPublished:false}],[f],f),[]);
  }
});

test('subject cards keep one final Micro edition and exclude notes and solutions across years', () => {
  const {subjectMaterials,years} = require('../utils/marketSeo');
  for (const year of Object.keys(years)) {
    const course = {...file,year};
    const micro = {...p,year,title:'Calculus Important Questions',contentType:'micro',price:59};
    const final = {...micro,_id:'new',slug:'final-copy',title:micro.title+' — Final'};
    const files = [course,{...course,_id:'old',url:'/product?id=abc'},
      {...course,_id:'newlink',url:'https://sppupyq.live/product?id=final-copy'},
      {...course,_id:'external',url:'https://example.com/product?id=abc'}];
    const items = subjectMaterials([micro,final,final,{...p,year},
      {...micro,_id:'n',contentType:'notes'}, {...micro,_id:'s',title:'Calculus PYQ Solutions'},
      {...micro,_id:'other',pattern:'2019',title:'Other edition'}],files,course);
    assert.deepEqual(items.filter(x=>x.inlineEligible).map(x=>[x._id,x.price,x.linkedFileIds]),[['new',59,['old','newlink']]]);
  }
});

test('subject section includes all eligible editions beyond four and keeps notes and solutions below', () => {
  const {subjectMaterials} = require('../utils/marketSeo');
  const items = ['notes','solved','micro','imp','revision','subject-pack','pyq'].map((contentType,i) =>
    ({...p,_id:String(i),pattern:'2024',contentType,title:'Calculus '+contentType}));
  const result = subjectMaterials([...items,...items],[file],file);
  assert.equal(result.length,items.length);
  assert.deepEqual(result.filter(x=>x.inlineEligible).map(x=>x.contentType),['micro','imp']);
  assert.doesNotMatch(JSON.stringify(result),/pdfUrl|premiumKey|example.org/);
});

test('legacy pinned links and Final variants share a single golden card', () => {
  const {subjectMaterials} = require('../utils/marketSeo');
  const micro = {...p, contentType:'micro', title:'Calculus — Most Probable Questions Micro'};
  const final = {...micro, _id:'latest', slug:'new-edition', title:'- Calculus -Final— Most Probable Questions Micro'};
  const files = [file, {...file,_id:'1',url:'/product?id=abc'},
    {...file,_id:'2',url:'https://sppupyq.live/product.html?id=new-edition'},
    {...file,_id:'3',url:'https://elsewhere.example/product.html?id=new-edition'}];
  for (const products of [[micro,final],[final,micro]]) {
    const result = subjectMaterials(products,files,file);
    assert.equal(result.length,1);
    assert.equal(result[0]._id,'latest');
    assert.deepEqual(result[0].linkedFileIds.sort(),['1','2']);
  }
});

test('matching gated Micro keeps its unlock flow without suppressing distinct paid products', () => {
  const {subjectMaterials} = require('../utils/marketSeo');
  const gated = {...file,originalName:'MICRO — Calculus — Important Questions',downloadGate:{enabled:true,type:'whatsapp'}};
  const micro = {...p,contentType:'micro',title:'Calculus — Important Questions Micro'};
  const other = {...micro,_id:'other',title:'Calculus — Important Questions Micro (Unit 2)'};
  const result = subjectMaterials([micro,other],[file,gated],file);
  assert.deepEqual(result.map(x=>x._id),['other']);
  assert.deepEqual(result[0].linkedFileIds,[]);
});

test('catalog aliases stay scoped to the correct SE branch and pattern', () => {
  const {subjectMaterials} = require('../utils/marketSeo');
  const course = {...file,branch:'Electronics & Telecommunication',subject:'Electronics Circuit'};
  const notes = {...p,subject:undefined,branch:course.branch,title:'Electronics Circuits — Handwritten Notes',contentType:'notes',pattern:'2024'};
  assert.equal(subjectMaterials([notes],[course],course).length,1);
  assert.equal(subjectMaterials([{...notes,pattern:'2019'}],[course],course).length,0);
  const other = {...course,branch:'Computer Engineering'};
  assert.equal(subjectMaterials([{...notes,branch:other.branch}],[other],other).length,0);
});
