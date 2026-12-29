// Check model availability without sending student text or generating a paid response.
const root = 'https://generativelanguage.googleapis.com/v1beta/models/';
function model() {
  return process.env.GEMINI_STUDY_MODEL || 'gemini-3.1-flash-lite';
}
function headers() {
  return {'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY};
}
async function check(req,res) {
  res.set('Cache-Control','no-store');
  if (!process.env.GEMINI_API_KEY) return res.json({status:'Missing GEMINI_API_KEY'});
  try {
    const response=await fetch(root+encodeURIComponent(model()),{headers:headers(),signal:AbortSignal.timeout(6000)});
    const data=await response.json();
    const available=response.ok && data.supportedGenerationMethods?.includes('generateContent');
    return res.json({status:available?'Model accessible. Generation requires a Premium session.':'Check API access and GEMINI_STUDY_MODEL.'});
  } catch {return res.json({status:'Model lookup unavailable.'});}
}
async function generate(body) {
  const response=await fetch(root+encodeURIComponent(model())+':generateContent',{
    method:'POST', signal:AbortSignal.timeout(25000), headers:headers(),body:JSON.stringify(body)
  });
  if(!response.ok) throw Error('Study provider unavailable');
  const data=await response.json();
  return data.candidates?.[0]?.content?.parts?.map(p=>p.text).join('');
}
module.exports={check,generate};
