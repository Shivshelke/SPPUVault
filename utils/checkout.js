const crypto = require('node:crypto');
const {ObjectId,toObjectId} = require('./db');
const Purchase = require('../models/Purchase');
const Order = require('../models/Order');
const Coupon = require('../models/Coupon');
const Product = require('../models/Product');
const {sendPurchaseEmail} = require('./email');

function signed(body, signature, secret) {
  if (!secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const digest = crypto.createHmac('sha256',secret).update(body).digest();
  return crypto.timingSafeEqual(digest, Buffer.from(signature,'hex'));
}

function ownership(user,product) {
  return {user:{$in:[toObjectId(user),String(user)]},product:{$in:[toObjectId(product),String(product)]}};
}

// Keep existing ObjectIds intact. New checkouts converge on one Mongo _id per
// user/product even when webhook, browser and free checkout race each other.
async function grant(data) {
  if (!data.user || !data.product) throw Error('Missing purchase identity');
  const filter = ownership(data.user,data.product);
  if (await Purchase.findOne(filter)) return null;
  const key = JSON.stringify([String(data.user),String(data.product)]);
  const _id = new ObjectId(crypto.createHash('sha256').update(key).digest('hex').slice(0,24));
  try {
    return await Purchase.create({...data,_id,user:toObjectId(data.user),product:toObjectId(data.product),purchasedAt:new Date()});
  } catch (error) {
    if (error.code === 11000 && await Purchase.findOne(filter)) return null;
    throw error;
  }
}

async function fulfill(order,paymentId,student) {
  if (!order.user || !paymentId || !order.items?.length || !['pending','completed'].includes(order.status) ||
      (order.paymentId && order.paymentId !== paymentId)) return false;
  const claim = await Order.updateOne({_id:order._id,status:{$in:['pending','completed']},
    $or:[{paymentId:null},{paymentId}]},{$set:{paymentId}});
  if (!claim.matchedCount) return false;
  for (const item of order.items) {
    const product = item.product?._id || item.product;
    const purchase = await grant({user:order.user,product,orderId:order._id,
      pricePaid:order.amount,couponCode:order.couponCode || null});
    if (!purchase) continue;
    if (order.couponCode) await Coupon.updateOne({code:order.couponCode},{$inc:{usedCount:1}});
    if (student) {
      try {
        const p = await Product.findById(product);
        if (p) await sendPurchaseEmail(student.email,student.username,p.title,order.amount,purchase._id);
      } catch { console.warn('Receipt delivery failed'); }
    }
  }
  await Order.updateOne({_id:order._id,paymentId},{$set:{status:'completed'}});
  return true;
}

async function verify(req,res) {
  const {razorpay_order_id:id,razorpay_payment_id:payment,razorpay_signature:signature,dbOrderId} = req.body || {};
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return res.status(503).json({error:'Payment verification unavailable'});
  if (![id,payment].every(v=>typeof v==='string' && /^[\w-]+$/.test(v)) ||
      !signed(id+'|'+payment,signature,secret)) return res.status(400).json({error:'Invalid payment signature'});
  try {
    const order = await Order.findOne({orderId:id});
    if (!order || !req.user?._id || String(order.user)!==String(req.user._id) ||
        (dbOrderId !== undefined && String(order._id)!==dbOrderId))
      return res.status(403).json({error:'Order unavailable'});
    if (!await fulfill(order,payment,req.user)) return res.status(409).json({error:'Order conflict'});
    res.json({success:true,message:'Payment verified successfully'});
  } catch { res.status(500).json({error:'Payment verification failed'}); }
}
module.exports = {verify,grant,fulfill,signed,ownership};
