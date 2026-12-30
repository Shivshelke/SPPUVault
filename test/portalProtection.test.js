const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const {once} = require('node:events');
const {ObjectId} = require('../utils/db');
const Purchase = require('../models/Purchase');
const Order = require('../models/Order');
const Product = require('../models/Product');
const File = require('../models/File');
const Student = require('../models/Student');
const checkout = require('../utils/checkout');
const secret = () => crypto.randomBytes(32).toString('hex');
process.env.JWT_SECRET = secret();
process.env.SESSION_SECRET = secret();
process.env.RAZORPAY_KEY_SECRET = secret();
process.env.RAZORPAY_WEBHOOK_SECRET = secret();
const {signToken} = require('../utils/jwt');
const user = new ObjectId(), product = new ObjectId();
const header = {authorization:'Bearer '+signToken({isStudent:true,studentUser:'test',studentUserId:String(user)})};
const signature = (msg,key) => crypto.createHmac('sha256',key).update(msg).digest('hex');
async function start(t) {
  const app=express();
  app.use(require('cookie-parser')(),require('../middleware/jwtSession'));
  app.use('/api/payment/webhook',express.raw({type:'application/json'}));
  app.use(express.json());
  app.use('/api/payment',require('../routes/payment'));
  app.use('/api/marketplace',require('../routes/marketplace'));
  app.use('/api',require('../routes/api'));
  t.mock.method(Student,'findOne',async()=>({_id:user,username:'test'}));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const request=fetch;
  return (path,opts={})=>request('http://127.0.0.1:'+server.address().port+'/api/'+path,{redirect:'manual',...opts});
}

test('webhook and checkout callbacks share one entitlement and validate order ownership',async t=>{
  const api=await start(t);
  const order={_id:new ObjectId(),orderId:'order_test',status:'pending',user,amount:49,items:[{product}]};
  const records=new Map();
  t.mock.method(Order,'findOne',async()=>order);
  t.mock.method(Order,'updateOne',async()=>({matchedCount:1}));
  t.mock.method(Product,'findById',async()=>null);
  t.mock.method(Purchase,'findOne',async()=>[...records.values()][0]);
  t.mock.method(Purchase,'create',async d=>{
    if(records.has(String(d._id))) throw Object.assign(Error('duplicate'),{code:11000});
    records.set(String(d._id),d);return d;
  });
  const callback={razorpay_order_id:order.orderId,razorpay_payment_id:'pay_test',
    razorpay_signature:signature('order_test|pay_test',process.env.RAZORPAY_KEY_SECRET)};
  const post=(path,body,headers=header)=>api(path,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(body)});
  const webhook=amount=>{
    const body={event:'payment.captured',payload:{payment:{entity:{amount,id:'pay_test',currency:'INR',order_id:order.orderId}}}};
    return post('payment/webhook',body,{'x-razorpay-signature':signature(JSON.stringify(body),process.env.RAZORPAY_WEBHOOK_SECRET)});
  };
  assert.equal((await webhook(1)).status,409);
  assert.equal((await post('payment/verify-payment',callback,{})).status,401);
  assert.equal((await post('marketplace/verify-payment',{...callback,dbOrderId:'different'})).status,403);
  assert.equal((await post('payment/verify-payment',{...callback,razorpay_signature:'bad'})).status,400);
  order.user=new ObjectId();
  assert.equal((await post('payment/verify-payment',callback)).status,403);
  order.user=user;
  assert.equal(records.size,0);
  const responses = await Promise.all([webhook(4900),post('payment/verify-payment',callback),post('marketplace/verify-payment',callback)]);
  assert.deepEqual(responses.map(r=>r.status),[200,200,200]);
  assert.equal(records.size,1);
  assert.equal([...records.values()][0].pricePaid,49);
  assert.equal(await checkout.grant({user,product,pricePaid:0}),null);
});

test('gate uses file-bound timed group visits and redacts the storage fields', async t=>{
  const api=await start(t);
  const file={_id:String(product),subject:'Maths',url:'https://example.org/file',publicId:'private',
    downloadGate:{enabled:true,type:'both',whatsappUrl:'https://whatsapp.com/example',telegramUrl:'https://t.me/example'}};
  t.mock.method(File,'findById',async()=>file);
  t.mock.method(File,'find',()=>({sort:()=>[file]}));
  const [row]=await (await api('files')).json();
  assert.equal(row.url,undefined);assert.equal(row.publicId,undefined);
  assert.equal((await api('preview/'+product)).status,403);
  assert.equal((await api('download/'+product)).status,403);
  const verify=cookie=>api('verify-gate/'+product,{method:'POST',headers:{cookie}});
  assert.equal((await verify('')).status,403);
  const cookies=[];
  for(const step of ['whatsapp','telegram']){
    const res=await api(row.downloadGate[step+'Url'].slice(5));
    assert.equal(res.status,302);
    cookies.push(res.headers.get('set-cookie').split(';')[0]);
  }
  assert.equal((await verify(cookies.join('; '))).status,403);
  const now=Date.now();
  t.mock.method(Date,'now',()=>now+8000);
  assert.equal((await verify(cookies[0])).status,403);
  const {token}=await (await verify(cookies.join('; '))).json();
  assert(token);
  assert.equal((await api('view/'+product+'?token='+token)).status,302);
  assert.equal(require('../utils/downloadGate').allowed({...file,_id:'other'},token),false);
});

test('purchased PDF is streamed without disclosing storage URLs, including legacy IDs',async t=>{
  const api=await start(t);
  const p={_id:product,title:'Test',pdfUrl:'https://res.cloudinary.com/demo/image/upload/local.pdf'};
  t.mock.method(Product,'findById',async()=>p);
  let owns=false;
  t.mock.method(Purchase,'findOne',async q=>owns && q.user.$in.includes(String(user)) && q.product.$in.includes(String(product)));
  const upstream=t.mock.method(global,'fetch',async()=>new Response('%PDF-local',{headers:{'content-type':'application/pdf'}}));
  const path='payment/stream/'+product;
  assert.equal((await api(path)).status,401);
  assert.equal((await api(path,{headers:header})).status,403);
  assert.equal(upstream.mock.callCount(),0);
  owns=true;
  const r=await api(path,{headers:header});
  assert.equal(r.status,200);assert.equal(r.headers.get('location'),null);
  assert.match(r.headers.get('cache-control'),/no-store/);
  assert.equal(await r.text(),'%PDF-local');
});

test('marketplace accepts historical and newer filter names', async t=>{
  const api=await start(t);
  t.mock.method(Product,'find',q=>({sort:()=>q.contentType.$in.map(contentType=>({_id:contentType,contentType,isPublished:true,title:'test'}))}));
  for(const [name,alias] of [['pyq','solved'],['imp','micro']]){
    const products=await (await api('marketplace/products?content='+name)).json();
    assert.deepEqual(products.map(p=>p.contentType),[name,alias]);
  }
});

test('unpublished products cannot be ordered or receive coupons',async t=>{
  const api=await start(t);
  t.mock.method(Product,'findById',async()=>({_id:product,isPublished:false,price:49}));
  for (const path of ['payment/create-order','marketplace/create-order','payment/apply-coupon']){
    const r=await api(path,{method:'POST',headers:{...header,'content-type':'application/json'},
      body:JSON.stringify({productId:String(product),couponCode:'demo'})});
    assert.equal(r.status,404);
  }
});

test('admin login requires configured credentials and signed session',async t=>{
  const app=express();
  app.use(express.json(),require('cookie-parser')(),require('../middleware/jwtSession'));
  app.use('/auth',require('../routes/auth'));
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const endpoint='http://127.0.0.1:'+server.address().port+'/auth/login';
  const credentials={username:'test',password:secret()};
  const login=()=>fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(credentials)});
  delete process.env.ADMIN_PASSWORD_HASH;
  delete process.env.ADMIN_PASSWORD;
  process.env.ADMIN_USERNAME=credentials.username;
  assert.equal((await login()).status,503);
  process.env.ADMIN_PASSWORD=credentials.password;
  const r=await login();
  assert.equal(r.status,200);
  assert.equal(require('../utils/jwt').verifyToken((await r.json()).token).isAdmin,true);
});

test('missing signing secrets never authorize payments or gate requests',async t=>{
  const api=await start(t);
  const key=process.env.RAZORPAY_KEY_SECRET;
  delete process.env.RAZORPAY_KEY_SECRET;
  t.after(()=>{process.env.RAZORPAY_KEY_SECRET=key;});
  const r=await api('payment/verify-payment',{method:'POST',headers:header});
  assert.equal(r.status,503);
  assert.equal(checkout.signed('payload','0'.repeat(64),undefined),false);
  assert.equal(require('../utils/downloadGate').allowed({_id:'sample'},undefined),false);
});
