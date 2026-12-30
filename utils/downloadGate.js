const jwt = require('jsonwebtoken');
const hosts = {whatsapp:['whatsapp.com','wa.me'],telegram:['t.me','telegram.me','telegram.org']};
const secret = () => process.env.SESSION_SECRET || process.env.JWT_SECRET;
const cookie = (id,step) => 'gate_'+id+'_'+step;
const active = file => file?.downloadGate?.enabled && file.downloadGate.type !== 'none';
function required(file) {
  if (!active(file)) return [];
  return file.downloadGate.type === 'both' ? ['whatsapp','telegram'] : [file.downloadGate.type];
}
function valid(token,file,step) {
  try {
    const data = jwt.verify(token,secret(),{algorithms:['HS256'],audience:'download-gate',subject:String(file._id)});
    return data.step === step && data.type === file.downloadGate.type;
  } catch { return false; }
}
function sign(file,step) {
  return jwt.sign({step,type:file.downloadGate.type},secret(),{audience:'download-gate',
    subject:String(file._id),expiresIn:'15m',notBefore:step==='download'?0:7});
}
function publicFile(file) {
  if (!active(file)) return file;
  const result = {};
  for (const field of ['_id','originalName','subject','subjectCode','year','branch','pattern','semester',
    'examType','session','size','fileSize','uploadDate','isPinned','contentType','solutionType','solutionUrl'])
    if (file[field] !== undefined && !(field==='solutionUrl' && file[field]===file.url)) result[field]=file[field];
  result.downloadGate = {enabled:true,type:file.downloadGate.type};
  for (const step of required(file)) {
    result.downloadGate[step+'Url']='/api/gate-step/'+file._id+'/'+step;
  }
  return result;
}
function visit(req,res,file) {
  const step=req.params.step;
  if (!Object.hasOwn(hosts,step) || !required(file).includes(step)) return res.sendStatus(404);
  let target;
  try { target=new URL(file.downloadGate[step+'Url']); } catch { return res.sendStatus(400); }
  if (target.protocol!=='https:' || !hosts[step].some(h=>target.hostname===h || target.hostname.endsWith('.'+h)))
    return res.sendStatus(400);
  if (!secret()) return res.sendStatus(503);
  res.cookie(cookie(file._id,step),sign(file,step),{httpOnly:true,secure:req.secure,sameSite:'lax',
    path:'/api/verify-gate/'+file._id,maxAge:900000});
  res.set('Cache-Control','no-store').redirect(302,target.href);
}
function unlock(req,res,file) {
  const steps=required(file);
  if (!steps.length || !steps.every(step=>valid(req.cookies?.[cookie(file._id,step)],file,step)))
    return res.status(403).json({error:'Complete the download steps first.'});
  res.set('Cache-Control','no-store').json({success:true,token:sign(file,'download')});
}
module.exports={active,publicFile,visit,unlock,allowed:(file,token)=>valid(token,file,'download')};
