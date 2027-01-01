const express = require('express');
const router = express.Router();
const checkout = require('../utils/checkout');
const Razorpay = require('razorpay');
const Product = require('../models/Product');
const Purchase = require('../models/Purchase');
const Order = require('../models/Order');

async function createRazorpayOrder(options) {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret || key_id === 'rzp_test_placeholder') {
    throw new Error('Razorpay keys not configured. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.');
  }

  const auth = Buffer.from(`${key_id}:${key_secret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${auth}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(options)
  });

  const data = await res.json();
  if (!res.ok) {
    const msg = data?.error?.description || data?.error?.message || 'Failed to create Razorpay order';
    throw new Error(msg);
  }
  return data;
}

const {publicProduct, subjectMaterials, years} = require('../utils/marketSeo');
const {ObjectId} = require('../utils/db');
router.get('/preview/:id', async (req,res) => {
  if (!ObjectId.isValid(req.params.id)) return res.sendStatus(404);
  try {
    const p = await Product.findById(req.params.id);
    if (!p?.isPublished) return res.sendStatus(404);
    await require('../utils/marketPreview').preview(p,res);
  } catch {
    res.redirect('/logo.png');
  }
});

router.get('/related', async (req,res) => {
  const {year,branch,subject,pattern} = req.query;
  if (![year,branch,subject,pattern].every(v => typeof v === 'string' && v.trim() && v.length <= 200)
      || !Object.hasOwn(years,year) || !['2019','2024','2025'].includes(pattern)) return res.json([]);
  try {
    const course = year === 'first' ? {year} : {year,branch};
    const names = require('../utils/subjects').subjectFilter(year,branch,subject);
    const files = await require('../models/File').find({...course,subject:names,contentType:'regular'},
      'year branch subject pattern session originalName url downloadGate').lean();
    if (!files.length) return res.json([]);
    const products = await Product.find({...course,isPublished:true},
      'title slug description year branch pattern subject contentType price isPublished').sort({createdAt:-1});
    res.json(subjectMaterials(products,files,{year,branch,subject,pattern}));
  } catch { res.status(503).json([]); }
});

// GET /api/marketplace/products
router.get('/products', async (req, res) => {
  try {
    const { year, branch, semester, content, search } = req.query;
    if (![year,branch,semester,content,search].every(v => v === undefined || typeof v === 'string'))
      return res.sendStatus(400);
    const query = { isPublished: true };
    
    if (year && year !== 'all') query.year = year;
    if (branch && branch !== 'all') query.branch = branch;
    if (semester && semester !== 'all') query.semester = semester;
    if (content && content !== 'all') query.contentType = content === 'pyq' ? {$in:['pyq','solved']} :
      content === 'imp' ? {$in:['imp','micro']} : content;
    
    if (search) {
      const regex = new RegExp(String(search).slice(0,120).replace(/[.*+?^{}()\[\]|\\$]/g, '\\$&'), 'i');
      query.$or = [{ title: regex }, { subject: regex }, { branch: regex }];
    }

    const products = await Product.find(query).sort({ isPinned: -1, createdAt: -1 });
    res.json(products.filter(p => p.isPublished).map(publicProduct));
  } catch (err) {
    console.error('Marketplace Products API Error:', err);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// GET /api/marketplace/product/:id
router.get('/product/:id', async (req, res) => {
  try {
    const { ObjectId } = require('../utils/db');
    let product;
    if (ObjectId.isValid(req.params.id)) {
      product = await Product.findById(req.params.id);
    }
    if (!product) {
      product = await Product.findOne({ slug: req.params.id });
    }
    if (!product?.isPublished) return res.status(404).json({ error: 'Product not found' });
    res.json(publicProduct(product));
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch product' });
  }
});

// POST /api/marketplace/create-order
const {requireAuth} = require('../middleware/auth');
router.post('/create-order', requireAuth, async (req, res) => {
  try {
    if (!req.session || !req.session.isStudent) {
      return res.status(401).json({ error: 'Please login to purchase.' });
    }

    const { productId } = req.body;
    const { ObjectId } = require('../utils/db');
    let product;
    if (typeof productId !== 'string' || !productId) return res.status(400).json({error:'Invalid product'});
    if (ObjectId.isValid(productId)) {
      product = await Product.findById(productId);
    }
    if (!product) {
      product = await Product.findOne({ slug: productId });
    }
    if (!product?.isPublished) return res.status(404).json({ error: 'Product not found' });

    if (await Purchase.findOne(checkout.ownership(req.user._id,product._id)))
      return res.status(400).json({error:'You have already purchased this product'});
    const amount = product.discountPrice ? product.discountPrice : product.price;

    const options = {
      amount: amount * 100, // amount in the smallest currency unit (paise)
      currency: "INR",
      receipt: `receipt_${Date.now()}`
    };

    const order = await createRazorpayOrder(options);

    // Save preliminary order
    const newOrder = await Order.create({
      user: req.user._id,
      items: [{ product: product._id }],
      amount: amount,
      paymentGateway: 'razorpay',
      orderId: order.id,
      status: 'pending'
    });

    res.json({
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      key: process.env.RAZORPAY_KEY_ID,
      dbOrderId: newOrder._id
    });
  } catch (err) {
    console.error('Create Order Error:', err);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// POST /api/marketplace/verify-payment
router.post('/verify-payment', requireAuth, checkout.verify);

// GET /api/marketplace/my-purchases
router.get('/my-purchases', requireAuth, async (req,res) => {
  try {
    res.set('Cache-Control','private, no-store');
    const purchases = await Purchase.find({user:{$in:[req.user._id,String(req.user._id)]}}).sort({purchasedAt:-1});
    res.json(purchases.map(({_id,product,pricePaid,purchasedAt,orderId}) =>
      ({_id,product:product?._id || product,pricePaid,purchasedAt,orderId})));
  } catch { res.status(500).json({error:'Failed to fetch purchases'}); }
});

module.exports = router;
