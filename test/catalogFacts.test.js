const test = require('node:test');
const assert = require('node:assert/strict');
const {subjectFacts, isRevision} = require('../utils/catalogFacts');

test('semester and course metadata require consistent evidence within the academic year', () => {
  const a = {semester:'any',originalName:'Data Structures — Important Questions Micro (SE Computer, Sem III)',subjectCode:'PCC-201-COM'};
  assert.deepEqual(subjectFacts([a], 'second'), ['Semester 3','Subject code PCC-201-COM']);
  assert.deepEqual(subjectFacts([a,{semester:'4',subjectCode:'PCC-203-COM'}], 'second'), []);
  assert.deepEqual(subjectFacts([{semester:'III',subjectCode:'6582-236'}], 'first'), []);
  assert.deepEqual(subjectFacts([{...a,semester:'4'}], 'second'), ['Subject code PCC-201-COM']);
  assert.equal(isRevision(a),true);
  assert.equal(isRevision({originalName:'MICRO — Maths II'}),true);
  assert.equal(isRevision({originalName:'SE-2024-Nov-2025-6582-236-Data-Structures-70M'}),false);
});

test('edge sitemap backup survives origin failure but never replaces a fresh sitemap', async () => {
  const source = require('node:fs').readFileSync(require.resolve('../worker.js'),'utf8');
  const data = new Map(), jobs = [];
  const caches = {default:{
    match:async key => data.get(key.url)?.clone(),
    put:async (key,res) => data.set(key.url,res)
  }};
  let online = false;
  const nodeHandler = {fetch:async () => online
    ? new Response('<urlset/>',{headers:{'content-type':'text/xml','cache-control':'public'}})
    : new Response('',{status:503})};
  const worker = require('node:vm').runInNewContext(
    source.slice(source.indexOf('const CACHEABLE_PREFIXES')).replace('export default','const worker =')+'\nworker',
    {caches,nodeHandler,URL,Request,Response,console});
  const fetchMap = () => worker.fetch(new Request('https://sppupyq.live/sitemap.xml'),{}, {waitUntil:p=>jobs.push(p)});
  assert.equal((await fetchMap()).status,503);
  online = true;
  await fetchMap();
  await Promise.all(jobs);
  for (const k of data.keys()) if (!k.includes('backup=')) data.delete(k);
  online = false;
  const backup = await fetchMap();
  assert.equal(await backup.text(),'<urlset/>');
  assert.equal(backup.headers.get('cache-control'),'no-store');
});
