const express = require('express');
const router = express.Router();
const Razorpay = require('razorpay');
const checkout = require('../utils/checkout');
const { sendPurchaseEmail } = require('../utils/email');
const Product = require('../models/Product');
const Order = require('../models/Order');
const Purchase = require('../models/Purchase');
const Coupon = require('../models/Coupon');
const { requireAuth } = require('../middleware/auth');
const https = require('https');

// Helper to validate and calculate coupon discount
async function validateCoupon(codeStr, product) {
  if (!codeStr || !codeStr.trim()) {
    return { valid: false, error: 'Coupon code is required' };
  }
  const cleanCode = codeStr.trim().toUpperCase();
  const coupon = await Coupon.findOne({ code: cleanCode });
  if (!coupon) {
    return { valid: false, error: 'Invalid coupon code' };
  }
  if (!coupon.isActive) {
    return { valid: false, error: 'This coupon is no longer active' };
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt) < new Date()) {
    return { valid: false, error: 'This coupon has expired' };
  }
  if (coupon.maxUses && coupon.usedCount >= coupon.maxUses) {
    return { valid: false, error: 'Coupon usage limit reached' };
  }
  if (coupon.minOrderValue && product.price < coupon.minOrderValue) {
    return { valid: false, error: `Minimum order of ₹${coupon.minOrderValue} required for this coupon` };
  }

  let discount = 0;
  if (coupon.discountType === 'percentage') {
    discount = Math.round((product.price * coupon.discountValue) / 100);
    if (coupon.maxDiscount && discount > coupon.maxDiscount) {
      discount = coupon.maxDiscount;
    }
  } else {
    discount = Math.round(coupon.discountValue);
  }

  discount = Math.min(product.price, Math.max(0, discount));
  const finalPrice = Math.max(0, product.price - discount);

  return {
    valid: true,
    coupon,
    discount,
    finalPrice,
    code: coupon.code
  };
}

// Native Fetch Razorpay Order Creator (100% Cloudflare Workers & Node Compatible)
async function createRazorpayOrder(options) {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret || key_id === 'rzp_test_placeholder') {
    throw new Error('Razorpay keys not configured. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Environment Variables.');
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

// POST /api/payment/apply-coupon
router.post('/apply-coupon', async (req, res) => {
  try {
    const { productId, couponCode } = req.body;
    if (!productId || !couponCode) {
      return res.status(400).json({ error: 'Product ID and coupon code are required' });
    }

    let product;
    const { ObjectId } = require('../utils/db');
    if (typeof productId !== 'string' || !productId) return res.status(400).json({error:'Invalid product'});
    if (ObjectId.isValid(productId)) {
      product = await Product.findById(productId);
    }
    if (!product) {
      product = await Product.findOne({ slug: productId });
    }
    if (!product?.isPublished) return res.status(404).json({ error: 'Product not found' });

    const result = await validateCoupon(couponCode, product);
    if (!result.valid) {
      return res.status(400).json({ error: result.error });
    }

    res.json({
      success: true,
      code: result.code,
      discount: result.discount,
      finalPrice: result.finalPrice,
      originalPrice: product.price,
      discountType: result.coupon.discountType,
      discountValue: result.coupon.discountValue
    });
  } catch (err) {
    console.error('Error applying coupon:', err);
    res.status(500).json({ error: 'Failed to apply coupon' });
  }
});

// POST /api/payment/create-order
router.post('/create-order', requireAuth, async (req, res) => {
  try {
    const { productId, couponCode } = req.body;
    if (!productId) return res.status(400).json({ error: 'Product ID is required' });

    let product;
    const { ObjectId } = require('../utils/db');
    if (typeof productId !== 'string' || !productId) return res.status(400).json({error:'Invalid product'});
    if (ObjectId.isValid(productId)) {
      product = await Product.findById(productId);
    }
    if (!product) {
      product = await Product.findOne({ slug: productId });
    }
    if (!product?.isPublished) return res.status(404).json({ error: 'Product not found' });

    // Check if user already purchased this product
    const existingPurchase = await Purchase.findOne(checkout.ownership(req.user._id,product._id));
    if (existingPurchase) {
      return res.status(400).json({ error: 'You have already purchased this product' });
    }

    let finalPrice = product.price;
    let appliedCoupon = null;
    let discountAmount = 0;

    if (couponCode && couponCode.trim()) {
      const couponRes = await validateCoupon(couponCode, product);
      if (!couponRes.valid) {
        return res.status(400).json({ error: couponRes.error });
      }
      finalPrice = couponRes.finalPrice;
      appliedCoupon = couponRes.coupon;
      discountAmount = couponRes.discount;
    }

    if (finalPrice === 0) {
      const newPurchase = await checkout.grant({
        user: req.user._id,
        product: product._id,
        pricePaid: 0,
        couponCode: appliedCoupon ? appliedCoupon.code : null,
        purchasedAt: new Date()
      });
      if (!newPurchase) return res.json({success:true,isFree:true});

      if (appliedCoupon) {
        await Coupon.updateOne({ _id: appliedCoupon._id }, { $inc: { usedCount: 1 } });
      }

      // Send email receipt
      try {
        await sendPurchaseEmail(req.user.email, req.user.username, product.title, 0, newPurchase._id);
      } catch (mailErr) {
        console.error('[Free Purchase Mail Error]:', mailErr);
      }

      return res.json({
        success: true,
        isFree: true
      });
    }

    // Razorpay amount is in paise (multiply by 100)
    const options = {
      amount: Math.round(finalPrice * 100),
      currency: 'INR',
      receipt: `rcpt_${Date.now()}_${String(req.user._id).slice(-8)}`
    };

    const order = await createRazorpayOrder(options);

    // Save pending order to our DB
    const newOrder = await Order.create({
      user: req.user._id,
      items: [{ product: product._id }],
      amount: finalPrice,
      couponCode: appliedCoupon ? appliedCoupon.code : null,
      discount: discountAmount,
      paymentGateway: 'razorpay',
      orderId: order.id,
      status: 'pending'
    });

    res.json({
      success: true,
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      key: process.env.RAZORPAY_KEY_ID
    });
  } catch (error) {
    res.status(500).json({error:'Failed to create order'});
  }
});

// POST /api/payment/verify-payment
router.post('/verify-payment', requireAuth, checkout.verify);

// GET /api/payment/my-purchases
router.get('/my-purchases', requireAuth, async (req, res) => {
  try {
    res.set('Cache-Control','private, no-store');
    const rawPurchases = await Purchase.find({user:{$in:[req.user._id,String(req.user._id)]}}).sort({ createdAt: -1, purchasedAt: -1 });
    const productIds = rawPurchases.map(p => p.product).filter(Boolean);
    const products = await Product.find({ _id: { $in: productIds } });
    const productMap = new Map();
    products.forEach(p => productMap.set(String(p._id), p));

    const purchases = rawPurchases.map(p => {
      const prod = productMap.get(String(p.product)) || null;
      return {
        _id:p._id, pricePaid:p.pricePaid, orderId:p.orderId,
        product: prod ? require('../utils/marketSeo').publicProduct(prod) : null,
        purchasedAt: p.purchasedAt || p.createdAt || new Date()
      };
    });
    res.json(purchases);
  } catch (error) {
    console.error('Error fetching purchases:', error);
    res.status(500).json({ error: 'Failed to fetch purchases' });
  }
});

// GET /api/payment/stream/:productId
// Securely streams or redirects to the PDF if the user has bought it
router.get('/stream/:productId', requireAuth, async (req, res) => {
  try {
    res.set('Cache-Control','private, no-store');
    const id = req.params.productId;
    const product = require('../utils/db').ObjectId.isValid(id)
      ? await Product.findById(id) : await Product.findOne({slug:id});
    if (!product?._id || !await Purchase.findOne(checkout.ownership(req.user._id,product._id)))
      return res.status(403).json({error:'Purchase required'});
    if (!product || !product.pdfUrl) {
      return res.status(404).json({ error: 'PDF not found' });
    }

    const url = new URL(product.pdfUrl);
    if (url.protocol !== 'https:' || url.username || url.password) return res.sendStatus(502);
    // Retain compatibility with older Drive products. Never forward Cloudinary links.
    if (url.host === 'drive.google.com') return res.redirect(url.href);
    if (url.host !== 'res.cloudinary.com' || !url.pathname.includes('/upload/')) return res.sendStatus(502);
    const upstream = await fetch(url.href,{redirect:'manual'});
    if (upstream.status !== 200 || !/^application\/pdf\b/i.test(upstream.headers.get('content-type')))
      return res.sendStatus(502);
    const title = (product.title || 'premium_material').replace(/[^a-zA-Z0-9_-]/g,'_').slice(0,120);
    res.set({'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="${title}.pdf"`,
      'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
    const { Readable } = require('node:stream');
    const { pipeline } = require('node:stream/promises');
    await pipeline(Readable.fromWeb(upstream.body),res);
  } catch {
    if (!res.headersSent) return res.status(502).json({ error: 'Failed to load PDF' });
    res.destroy();
  }
});

// POST /api/payment/webhook
// This receives Razorpay server-to-server notifications
router.post('/webhook', async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

    if (!secret) {
      console.error('Webhook failed: RAZORPAY_WEBHOOK_SECRET not configured in .env');
      return res.status(500).send('Webhook secret not configured');
    }

    // req.body is a Buffer here because we used express.raw() in server.js
    if (!checkout.signed(req.body,signature,secret)) {
      console.warn('Webhook signature mismatch');
      return res.status(400).send('Invalid signature');
    }

    // Parse the raw body to JSON
    const payload = JSON.parse(req.body.toString());

    if (payload.event === 'payment.captured') {
      const payment = payload.payload.payment.entity;
      const orderId = payment.order_id;
      
      if (orderId) {
        const order = await Order.findOne({ orderId: orderId });
        if (order) {
          if (payment.currency !== 'INR' || payment.amount !== Math.round(order.amount * 100) ||
              !await checkout.fulfill(order,payment.id)) return res.status(409).send('Order conflict');
        }
      }
    }

    // Always return 200 OK so Razorpay doesn't retry
    res.status(200).send('OK');
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).send('Server Error');
  }
});

module.exports = router;
