export function suggest(input, config) {
  const words = new Set();
  function collect(value) {
    if (typeof value==='string') words.add(value);
    else if(value && typeof value==='object') Object.values(value).forEach(collect);
  }
  for (const key of ['first','second','third','fourth']) {
    collect(config[key]?.branches);
    collect(config[key]?.subjects);
  }
  const normalize = value=>value.toLowerCase().replace(/[^a-z0-9]/g,'');
  const q = normalize(input);
  if(q.length<2 || q.length>64) return '';
  let best='', score=Math.min(4,Math.ceil(q.length/4)+1);
  for(const word of words) {
    const variants=[normalize(word), ...word.toLowerCase().split(/\W+/),word.toLowerCase().split(/\W+/).map(w=>w[0]).join('')];
    for(const candidate of variants) {
      if(Math.abs(candidate.length-q.length)>=score) continue;
      let row=Array.from({length:q.length+1},(_,i)=>i);
      for(const ch of candidate) {
        const next=[row[0]+1];
        for(let i=1;i<=q.length;i++) next.push(Math.min(next[i-1]+1,row[i]+1,row[i-1]+Number(ch!==q[i-1])));
        row=next;
      }
      if(row[q.length]<score && (q.length>3 || row[q.length]===0)) {
        best=word;
        score=row[q.length];
      }
    }
  }
  return best;
}
