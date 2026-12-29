(() => {
  const all = new Map();
  const read = key => {
    try { return JSON.parse(localStorage.getItem('vault:'+key)) || []; } catch { return []; }
  };
  function store(key, records) {
    try { localStorage.setItem('vault:'+key,JSON.stringify(records)); }
    catch { alert('Enable local storage to save papers on this device.'); }
  }
  function remember(key,id) {
    const paper = all.get(id);
    if (!paper) return;
    const previous = read(key);
    const next = previous.filter(item=>item.id!==id);
    if (key !== 'saved' || previous.length===next.length) next.unshift(paper);
    store(key,next.slice(0,key==='saved'?100:20));
  }
  window.paperLibrary = {
    index(files) {
      for (const f of files) all.set(String(f._id), {id:String(f._id),name:f.originalName||f.subject,
        subject:f.subject, pattern:f.pattern, semester:f.semester, gated:!!(f.downloadGate?.enabled && f.downloadGate.type!=='none')});
    },
    recent:id=>remember('recent',id),
    saved:id=>read('saved').some(item=>item.id===id)
  };
  document.addEventListener('click', event=>{
    const button = event.target.closest('[data-save]');
    if (button) {
      const id = button.dataset.save;
      remember('saved',id);
      document.querySelectorAll('[data-save]').forEach(el=>{
        if(el.dataset.save===id) el.textContent=paperLibrary.saved(id)?'★ Saved':'☆ Save paper';
      });
    }
    const link=event.target.closest('a[href^="/api/download/"]');
    if(link) remember('recent',link.pathname.split('/').pop());
  });
  function heartbeat() {
    if (document.hidden || !crypto.randomUUID) return;
    try {
      const id=sessionStorage.vaultTab ||= crypto.randomUUID();
      fetch('/api/study/active',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}).catch(()=>{});
    } catch {}
  }
  setTimeout(heartbeat,4000);
  setInterval(heartbeat,240000);
})();
