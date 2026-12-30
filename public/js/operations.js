(() => {
  const byId = id => document.getElementById(id);
  const selected = id => byId(id)?.value || '';
  const report = byId('portalReport');
  const format = rows => rows.map(row=>row._id+' ('+row.total+')').join(', ') || 'None yet';
  async function refresh() {
    try {
      const response=await fetch('/admin/insights',{cache:'no-store'});
      if(!response.ok) throw Error();
      const stats=await response.json();
      report.textContent=[
        'Database available · '+stats.active+' active portal tabs in the last 5 minutes',
        'Download requests, 30 days — '+format(stats.downloads),
        'Unmatched queries, 30 days — '+format(stats.misses),
        'Possible duplicate files — '+(stats.duplicates.join(', ')||'None')
      ].join('\n');
    } catch {report.textContent='Metrics unavailable. Check your admin session and database connection.';}
  }
  byId('refreshReport').onclick=refresh;
  byId('testAI').onclick=async()=>{
    const el=byId('aiStatus');
    el.textContent='Checking model access…';
    try {
      const response=await fetch('/admin/study-model');
      if(!response.ok) throw Error();
      el.textContent=(await response.json()).status;
    } catch { el.textContent='Check the admin session and retry.'; }
  };
  let interval;
  byId('operations').ontoggle=event=>{
    clearInterval(interval);
    if(event.target.open) {refresh();interval=setInterval(refresh,60000);}
  };
  const normalize=value=>value.toLowerCase().replace(/[^a-z0-9]/g,'');
  const queue=byId('batchList');
  byId('batchFiles').onchange=async()=>{
    queue.replaceChildren();
    const files=Array.from(byId('batchFiles').files);
    const year=selected('upYear'), branch=selected('upBranch'), pattern=selected('upPattern').split(' ')[0];
    if(!year || !branch || !pattern || files.length>20) {
      queue.textContent='Select year, branch and syllabus pattern first, then choose up to 20 PDFs.';
      return;
    }
    const subjects=Array.from(byId('upSubject').options).map(o=>o.value).filter(v=>v && v!=='__custom__');
    const seen=new Set();
    try {
      const response=await fetch('/admin/files?year='+encodeURIComponent(year));
      if(!response.ok) throw Error();
      for(const item of await response.json()) {
        if(item.branch===branch) seen.add(normalize(item.originalName||''));
      }
    } catch {queue.textContent='Cannot check duplicates. Try again.';return;}
    for(const file of files) {
      const name=normalize(file.name);
      const match=subjects.filter(s=>normalize(s).length>2 && name.includes(normalize(s))).sort((a,b)=>b.length-a.length)[0];
      const row=document.createElement('p');
      row.textContent=[file.name,branch,pattern].join(' · ')+' ';
      queue.append(row);
      if(seen.has(name) || file.size>20*1024*1024 || file.type!=='application/pdf') {
        row.append('Skipped — duplicate name, invalid type or over 20 MB.');
        continue;
      }
      seen.add(name);
      const subject=byId('upSubject').cloneNode(true);
      subject.removeAttribute('id');
      subject.setAttribute('aria-label','Subject for '+file.name);
      subject.disabled=false;
      subject.value=match||selected('upSubject');
      const status=document.createElement('span');
      row.append(subject,status);
      row.upload=async()=>{
        if (selected('upYear')!==year || selected('upBranch')!==branch || selected('upPattern').split(' ')[0]!==pattern) {
          status.textContent=' Selection changed. Choose the files again.';
          return;
        }
        if(!subject.value || subject.value==='__custom__') {status.textContent=' Choose an existing subject';return;}
        const form=new FormData();
        for(const [key,value] of Object.entries({year,branch,pattern,subject:subject.value,contentType:'regular',semester:selected('batchSem')||'any',pdf:file})) form.append(key,value);
        status.textContent=' Uploading…';
        try {
          const response=await fetch('/admin/upload?storage=' + document.getElementById('paperStorage').value,{method:'POST',body:form});
          if(!response.ok || !(await response.json()).success) throw Error();
          status.textContent=' Uploaded';
          subject.disabled=true;
          row.upload=null;
        } catch {status.textContent=' Failed. Check the file list before retrying.';}
      };
    }
  };
  byId('batchSend').onclick=async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try {for(const row of Array.from(queue.children)) await row.upload?.();}
    finally {button.disabled=false;}
  };
})();
