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
  assert.equal(related(Array(5).fill(p),[file],file).length,4);
  for (const patch of [{subject:'Calculus II'},{branch:'CE'},{year:'first'},{isPublished:false},
    {contentType:'notes'},{pattern:'2019'},{title:'Calculus (May 2025)'}])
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
