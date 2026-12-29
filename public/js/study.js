const el = id => document.getElementById(id);
const show = (id,text) => { el(id).textContent = text; };
const read = key => {
  try { return JSON.parse(localStorage.getItem('vault:'+key)); } catch { return null; }
};
function save(key,data) {
  try { localStorage.setItem('vault:'+key,JSON.stringify(data)); } catch { alert('Storage unavailable'); }
}
function countdown() {
  const date = el('exam').value;
  const now = new Date();
  const days = (Date.parse(date)-Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()))/86400000;
  show('countdown',!date?'':days<0?'Exam date passed':days===0?'Exam today':days+' days left');
}
el('exam').value=read('exam')||'';
el('exam').onchange=()=>{save('exam',el('exam').value);countdown();};
countdown();
setInterval(countdown,60000);

function list(key,papers) {
  show(key,papers.length?'':'No papers here yet.');
  for(const paper of papers) {
    const row=document.createElement('div');
    row.className='paper';
    const link=document.createElement('a');
    link.textContent=[paper.name,paper.semester && 'Sem '+paper.semester].filter(Boolean).join(' · ');
    link.href=paper.gated?'/?q='+encodeURIComponent(paper.subject):'/api/view/'+encodeURIComponent(paper.id);
    link.target='_blank';
    link.rel='noopener';
    if(key==='saved') {
      const remove=document.createElement('button');
      remove.textContent='Remove';
      remove.onclick=()=>{
        const next=(read('saved')||[]).filter(p=>p.id!==paper.id);
        save('saved',next);
        list(key,next);
      };
      const check=document.createElement('input');
      check.type='checkbox';
      check.disabled=paper.gated;
      check.value=paper.id;
      check.setAttribute('aria-label','Select '+paper.name);
      row.append(check,link,remove);
    } else row.append(link);
    el(key).append(row);
  }
}
for(const key of ['recent','saved']) list(key,read(key)||[]);
el('forget').onclick=()=>{save('recent',[]);list('recent',[]);};
el('selectAll').onclick=()=>{
  const boxes=Array.from(document.querySelectorAll('#saved input:enabled'));
  const select=boxes.some(box=>!box.checked);
  boxes.forEach(box=>box.checked=select);
};
window.addEventListener('storage',event=>{
  for(const key of ['saved','recent']) if(event.key==='vault:'+key) list(key,read(key)||[]);
});
el('zip').onclick=async()=>{
  const chosen=[...document.querySelectorAll('#saved input:checked')];
  if(!chosen.length||chosen.length>10) return show('zipResult','Select 1–10 unlocked papers.');
  el('zip').disabled=true;
  const files={};
  let bytes=0;
  try {
    await import('/vendor/index.js');
    for(const [index,box] of chosen.entries()) {
      show('zipResult','Reading '+(index+1)+' of '+chosen.length);
      try {
        const response=await fetch('/api/download/'+encodeURIComponent(box.value),{signal:AbortSignal.timeout(20000)});
        if(!response.ok) continue;
        const reader=response.body.getReader(), parts=[];
        while(true) {
          const {done,value}=await reader.read();
          if(done) break;
          bytes+=value.length;
          if(bytes>40000000) {await reader.cancel();throw Error();}
          parts.push(value);
        }
        const data=new Uint8Array(await new Blob(parts).arrayBuffer());
        if(String.fromCharCode(...data.slice(0,5))!=='%PDF-') continue;
        const name=box.nextSibling.textContent.replace(/[^a-z0-9.-]/gi,'_').slice(0,85);
        files[(index+1)+'-'+name.replace(/\.pdf$/i,'')+'.pdf']=data;
      } catch { /* External providers may require a separate browser tab. */ }
    }
    const count=Object.keys(files).length;
    if(count) {
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([window.fflate.zipSync(files,{level:0})],{type:'application/zip'}));
      a.download='SPPU-papers.zip';
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }
    show('zipResult',count+' of '+chosen.length+' included. Open skipped files individually. ZIP limit 40 MB.');
  } catch {show('zipResult','Could not prepare ZIP. Try individual downloads.');}
  finally {el('zip').disabled=false;}
};

async function notices() {
  try {
    const banner=await (await fetch('/api/banner')).json();
    const text=banner.isActive ? banner.text : '';
    show('notice',text);
    if(text && read('notice')!==text && read('alerts') && window.Notification?.permission==='granted') {
      new Notification('SPPUVault notice',{body:text});
    }
    save('notice',text);
  } catch {}
}
async function news() {
  notices();
  try {
    const response=await fetch('/api/study/latest');
    if(!response.ok) throw Error();
    const files=await response.json();
    const last=read('lastUpload');
    const fresh=files.filter(f=>last && Date.parse(f.uploadDate)>last).length;
    const text=fresh?fresh+' new since your last check.':'Latest uploads';
    show('news',text);
    list('latest',files.map(f=>({name:f.originalName,subject:f.subject,gated:true})));
    if(files.length) save('lastUpload',Date.parse(files[0].uploadDate));
    if(fresh && read('alerts') && window.Notification?.permission==='granted') new Notification('SPPUVault',{body:text});
  } catch {show('news','Updates temporarily unavailable.');}
}
news();
setInterval(news,300000);
function alertLabel(){show('notify',read('alerts')?'Turn off notifications':'Notify me while this page is open');}
alertLabel();
el('notify').onclick=async()=>{
  if(read('alerts')) save('alerts',false);
  else if(window.Notification && await Notification.requestPermission()==='granted') save('alerts',true);
  else show('news','Browser notifications unavailable. Check this page for updates.');
  alertLabel();
};

el('pdfs').onchange=async()=>{
  const files=[...el('pdfs').files];
  if(files.length>5 || files.reduce((n,f)=>n+f.size,0)>30000000) return show('readStatus','Choose at most 5 PDFs totalling 30 MB.');
  show('readStatus','Reading on this device…');
  try {
    const pdf=await import('/vendor/pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.mjs';
    const lines=[];
    for(const file of files) {
      const task=pdf.getDocument({data:await file.arrayBuffer(),isEvalSupported:false});
      const doc=await task.promise;
      try {
        for(let i=1;i<=Math.min(doc.numPages,20);i++) {
          const page=await doc.getPage(i);
          const {items}=await page.getTextContent();
          lines.push(items.map(item=>(item.str||'')+(item.hasEOL?'\n':' ')).join(''));
        }
      } finally {await task.destroy();}
    }
    const text=lines.join('\n').trim();
    if(text) el('questions').value=text;
    show('readStatus',text?'First 20 pages per file read. Remove headers and join wrapped questions.':'No text detected. Enter questions manually.');
  } catch (e) { console.warn(e.message); show('readStatus','Could not read PDF. Paste the questions below.');}
};
const lines=()=>el('questions').value.split(/\n/).map(q=>q.trim()).filter(Boolean);
el('sample').onclick=()=>{
  el('questions').value+='\nUnit 1: Define a stack.\nUnit 2: Explain a queue.\nUnit 1: Define a stack.\nUnit 2: Describe circular queues.';
};
el('count').onclick=()=>{
  const groups=new Map(), marks=new Map();
  for(const line of lines()) {
    const unit=line.match(/^unit\s*(\d+)\s*[:.-]?\s*/i);
    const points=line.match(/\[(\d{1,3})\s*marks?\]$/i);
    if(points && unit) marks.set(unit[1],(marks.get(unit[1])||0)+Number(points[1]));
    const text=line.replace(/\[\d{1,3}\s*marks?\]$/i,'').slice(unit?.[0].length||0).replace(/^q?\d+[.)]\s*/i,'').trim();
    const key=(unit?'Unit '+unit[1]:'Unassigned')+' · '+text.toLowerCase().replace(/[?.]+$/,'').replace(/\s+/g,' ');
    if(text) groups.set(key,(groups.get(key)||0)+1);
  }
  const total=[...marks.values()].reduce((a,b)=>a+b,0);
  const weight=total?[...marks].map(([unit,n])=>'Unit '+unit+' · '+n+' marks ('+Math.round(n/total*100)+'% of tagged marks)').join('\n')+'\n\n':'';
  show('counts',weight+[...groups].sort((a,b)=>b[1]-a[1]).map(([q,n])=>n+' × '+q).join('\n')||'Enter questions first.');
};
for(const id of ['analyse','explain']) el(id).onclick=async()=>{
  const text=id==='explain'?lines()[0]:el('questions').value.trim();
  if(!text || text.length>16000) return show('answer','Enter 1–16,000 characters.');
  show('answer','Reviewing…');
  try {
    const res=await fetch('/api/study/analyse',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,explain:id==='explain'})});
    if([401,403].includes(res.status)) return show('answer','Sign in with an active Premium account.');
    if(res.status===429) return show('answer','Daily review limit reached.');
    show('answer',(await res.json()).answer);
  } catch {show('answer','AI unavailable. Local counts and practice still work.');}
};
let timer;
el('start').onclick=()=>{
  clearInterval(timer);
  const bank=[...new Set(lines())];
  const tasks=[];
  while(bank.length && tasks.length<5) tasks.push(bank.splice(Math.floor(Math.random()*bank.length),1)[0]);
  show('quiz',tasks.length?'':'Enter questions first.');
  show('clock','');
  if(!tasks.length) return;
  for(const question of tasks) {
    const label=document.createElement('label');
    label.className='line';
    const box=document.createElement('input');
    box.type='checkbox';
    label.append(box,question);
    el('quiz').append(label);
  }
  const finish=document.createElement('button');
  finish.textContent='Finish self-test';
  el('quiz').append(finish);
  finish.onclick=()=>{
    clearInterval(timer);
    show('clock','Finished');
    show('quiz',el('quiz').querySelectorAll(':checked').length+' / '+tasks.length+' self-rated correct');
  };
  const end=Date.now()+600000;
  timer=setInterval(()=>{
    const left=Math.ceil((end-Date.now())/1000);
    if(left<=0) return finish.click();
    show('clock',Math.floor(left/60)+':'+String(left%60).padStart(2,'0'));
  },500);
};
for(const id of ['earned','possible','total']) el(id).oninput=()=>{
  const [a,b,c]=['earned','possible','total'].map(key=>el(key).valueAsNumber);
  show('estimate',a>=0 && a<=b && b>=1 && c>=1 && Number.isInteger(c)?(a/b*c).toFixed(1)+' / '+c:'Enter a valid score and exam total.');
};
