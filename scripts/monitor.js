const base = 'https://sppupyq.live';
const assert = require('node:assert/strict');
async function get(path, options={}) {
  const r=await fetch(base+path,{signal:AbortSignal.timeout(15000),...options});
  assert.ok(r.ok,path+' returned '+r.status);
  return r;
}
async function check() {
  assert.ok((await (await get('/api/config')).json()).first,'Configuration missing');
  const xml=await (await get('/sitemap.xml')).text();
  const urls=Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g),m=>m[1]);
  assert.ok(urls.length>7,'Only fallback sitemap available');
  const home=await (await get('/')).text();
  assert.ok(home.includes('/study#practice'));
  const collections=new Set(Array.from(home.matchAll(/href="(\/(?:papers|exams)\/\d{4})"/g),m=>m[1]));
  assert.ok(collections.size,'No public collections on homepage');
  for (const path of collections) {
    const html=await (await get(path)).text();
    assert.ok(html.includes('<li><a href=') && !html.includes('noindex'), 'Empty collection '+path);
  }
  const drive=await (await get('/sppu-pyq-drive-2024-pattern')).text();
  const ids=[...new Set(Array.from(drive.matchAll(/href="\/api\/download\/([a-f0-9]{24})"/g),m=>m[1]))];
  assert.ok(ids.length,'No direct papers');
  console.log(urls.length,'sitemap URLs,',ids.length,'unlocked papers');
  if(process.env.CHECK_PDFS==='yes') {
    const failures=[];
    // Sample a rotating slice of public files. Never follow untrusted redirects.
    const offset=Math.floor(Date.now()/86400000)*30;
    for(let i=0;i<Math.min(30,ids.length);i++) {
      const id=ids[(offset+i)%ids.length];
      try {
        const r=await fetch(base+'/api/view/'+id,{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(15000)});
        assert.equal(r.status,302);
        const url=new URL(r.headers.get('location'));
        if(url.protocol!=='https:' || url.port || !['res.cloudinary.com','drive.google.com'].includes(url.hostname)) {
          console.warn(id,'requires manual verification'); continue;
        }
        const pdf=await fetch(url,{redirect:'manual',method:'HEAD',signal:AbortSignal.timeout(10000)});
        if([404,410].includes(pdf.status)) failures.push(id);
        else if(!pdf.ok) console.warn(id,'inconclusive',pdf.status);
      } catch { failures.push(id); }
    }
    assert.deepEqual(failures,[],'Check paper IDs '+failures.join(', '));
  }
  if(!process.env.GSC_CREDENTIALS && process.env.CHECK_PDFS==='yes') {
    console.warn('::warning::Search Console inspection skipped. Configure GSC_CREDENTIALS for the site property.');
  }
  if(process.env.GSC_CREDENTIALS) {
    const {GoogleAuth}=require('google-auth-library');
    const auth=new GoogleAuth({credentials:JSON.parse(process.env.GSC_CREDENTIALS),scopes:['https://www.googleapis.com/auth/webmasters.readonly']});
    const client=await auth.getClient();
    for(const inspectionUrl of [base+'/',base+'/study',urls[Math.floor(Date.now()/86400000)%urls.length]]) {
      const {data}=await client.request({url:'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect',method:'POST',
        data:{siteUrl:process.env.GSC_SITE||base+'/',inspectionUrl}});
      const status=data.inspectionResult.indexStatusResult;
      console.log(inspectionUrl,status.verdict,status.coverageState);
      if(status.verdict!=='PASS') process.exitCode=1;
    }
  }
}
check().catch(e=>{console.error(e.name==='AssertionError'?e.message:'Portal check failed: '+e.name);process.exitCode=1;});
