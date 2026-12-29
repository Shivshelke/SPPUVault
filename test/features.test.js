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
  let docs=[];
  t.mock.method(File,'find',filter=>{
    assert.equal(filter.pattern,'2025');
    assert.equal(filter.contentType,'regular');
    return {sort:()=>({lean:async()=>docs})};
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
