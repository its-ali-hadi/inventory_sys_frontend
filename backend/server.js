require("dotenv").config();

const express = require("express");
const fileUpload = require("express-fileupload");
const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const config = require("./config.json");
const Product = require("./models/Product");
const Sale = require("./models/Sale");
const Setting = require('./models/Setting');
const mongoose = require("mongoose");
const cors = require('cors');
const { createCanvas, loadImage, registerFont } = require("canvas");

const app = express();
const PORT = process.env.PORT;

// إعدادات عامة
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(fileUpload());
app.use(express.static(path.join(__dirname, "public"))); // للخطوط والصور
app.use(cors({
  origin: process.env.CORS_URL, // رابط مشروع Vue
  methods: ['GET','POST','PUT','DELETE','PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
// اتصال بقاعدة البيانات MongoDB
mongoose
  .connect(process.env.MONGOURL)
  .then(() => {
    console.log("✅ database connected successfully");
  })
  .catch((err) => {
    console.error("❌ database connected error:", err);
  });

// دوال مساعدة
function reverseArabic(text) {
  return text.split(" ").reverse().join(" ");
}
function generateId() {
  return Date.now().toString();
}

// بيانات المشروع للفاتورة المصورة
app.locals.projectName = config.projectName;
app.locals.projectIMG = config.projectIMG;

// تسجيل خط عربي لصورة الفاتورة
registerFont(path.join(__dirname, "public", "fonts", "Cairo-Regular.ttf"), {
  family: "Cairo-Regular",
});

// ================================
//            APIs
// ================================

// 0) صحة السيرفر
app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "inventory-api", time: new Date().toISOString() });
});

// 1) المنتجات Products

// جلب المنتجات مع فلترة اختيارية بالقسم والبحث
app.get("/api/products", async (req, res, next) => {
  try {
    const { category, q, minQty, barcode } = req.query;
    const filter = {};

    if (category) filter.category = category;
    if (barcode) filter.barcode = barcode;
    if (q) filter.name = { $regex: q, $options: "i" };
    if (minQty) filter.qty = { $gte: parseInt(minQty, 10) || 0 };

    const products = await Product.find(filter).lean().sort({ qty: 1 });
    const categories = [...new Set(products.map((p) => p.category).filter(Boolean))];

    res.json({ products, categories });
  } catch (err) {
    next(err);
  }
});

// إضافة منتج جديد أو دمج مع الموجود (نفس منطقك)
app.post("/api/products", async (req, res, next) => {
  try {
    const { name, category, priceIn, priceOut, qty, expiryDate, barcode, imgPath } = req.body;

    if (!name || !category) {
      return res.status(400).json({ success: false, message: "name و category مطلوبان" });
    }

    let product = await Product.findOne({ name, category });

    if (product) {
      product.qty += +qty;
      if (priceIn !== undefined) product.priceIn = +priceIn;
      if (priceOut !== undefined) product.priceOut = +priceOut;
      if (expiryDate !== undefined) product.expiryDate = expiryDate;
      if (imgPath !== undefined) product.imgPath = imgPath;
      if (barcode !== undefined) product.barcode = barcode;

      await product.save();
      return res.json({ success: true, product, merged: true });
    } else {
      product = new Product({
        id: generateId(),
        name,
        category,
        priceIn: +priceIn || 0,
        priceOut: +priceOut || 0,
        qty: +qty || 0,
        expiryDate: expiryDate || null,
        imgPath: imgPath || null,
        lastSold: null,
        barcode: barcode || null,
      });
      await product.save();
      return res.status(201).json({ success: true, product, created: true });
    }
  } catch (err) {
    next(err);
  }
});

// جلب منتج واحد
app.get("/api/products/:id", async (req, res, next) => {
  try {
    const product = await Product.findOne({ id: req.params.id }).lean();
    if (!product) return res.status(404).json({ success: false, message: "المنتج غير موجود" });
    res.json({ success: true, product });
  } catch (err) {
    next(err);
  }
});

// تعديل منتج
app.put("/api/products/:id", async (req, res, next) => {
  try {
    const updates = req.body;
    await Product.updateOne({ id: req.params.id }, updates);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// حذف منتج
app.delete("/api/products/:id", async (req, res, next) => {
  try {
    await Product.deleteOne({ id: req.params.id });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// 2) البيع السريع والمبيعات Sales

// بيع سريع لمنتج واحد
app.post("/api/sales/quick", async (req, res, next) => {
  try {
    const { productId } = req.body;
    const prod = await Product.findOne({ id: productId });

    if (!prod) {
      return res.status(404).json({ success: false, message: "منتج غير موجود" });
    }
    if (prod.qty <= 0) {
      return res.json({ success: false, message: "❌ المنتج غير متوفر حالياً" });
    }

    prod.qty -= 1;
    if (prod.qty < 0) prod.qty = 0;
    prod.lastSold = new Date();
    await prod.save();

    const saleCount = await Sale.countDocuments();
    const saleId = (saleCount + 1).toString();
    const sale = new Sale({
      id: saleId,
      date: new Date(),
      items: [
        {
          productId: prod.id,
          name: prod.name,
          qty: 1,
          priceOut: prod.priceOut,
          priceIn: prod.priceIn,
        },
      ],
      paymentMethod: "Cash",
      orderNo: saleId,
    });
    await sale.save();

    res.json({
      success: true,
      message: "✅ تمت عملية البيع بنجاح",
      sale,
      receipt: `/receipt/${saleId}`,
    });
  } catch (err) {
    next(err);
  }
});

// إنهاء سلة بيع (checkout)
// إنهاء سلة بيع (checkout) — يحترم qty القادمة من الواجهة
app.post("/api/cart/checkout", async (req, res, next) => {
  try {
    const { items } = req.body; // شكلها: [{ id: "p1", qty: 5 }, ...]
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "السلة فارغة" });
    }

    // جلب كل المنتجات المطلوبة دفعة واحدة
    const ids = items.map(i => i.id);
    const productsMap = new Map(
      (await Product.find({ id: { $in: ids } })).map(p => [p.id, p])
    );

    // تحقق التوفر بالكامل (نمط صارم: إذا عنصر غير متوفر، نفشل العملية كلها)
    for (const it of items) {
      const requested = Math.max(1, parseInt(it.qty, 10) || 1);
      const prod = productsMap.get(it.id);
      if (!prod) {
        return res.status(404).json({ success: false, message: `المنتج غير موجود: ${it.id}` });
      }
      if ((prod.qty || 0) < requested) {
        return res.status(400).json({
          success: false,
          message: `الكمية غير كافية للمنتج: ${prod.name}. المتاح: ${prod.qty}, المطلوب: ${requested}`
        });
      }
    }

    // خصم الكميات وتكوين عناصر البيع
    const saleItems = [];
    let saleTotal = 0;

    for (const it of items) {
      const qtyReq = Math.max(1, parseInt(it.qty, 10) || 1);
      const prod = productsMap.get(it.id);

      prod.qty = Math.max(0, (prod.qty || 0) - qtyReq);
      prod.lastSold = new Date();
      await prod.save();

      saleItems.push({
        productId: prod.id,
        name: prod.name,
        qty: qtyReq,
        priceOut: prod.priceOut,
        priceIn: prod.priceIn
      });
      saleTotal += (prod.priceOut || 0) * qtyReq;
    }

    // إنشاء سجل البيع
    const saleCount = await Sale.countDocuments();
    const saleId = (saleCount + 1).toString();
    const sale = new Sale({
      id: saleId,
      date: new Date(),
      items: saleItems,
      paymentMethod: "cash",
      orderNo: saleId,
      total: saleTotal
    });
    await sale.save();

    res.json({
      success: true,
      sale,
      receipt: `/receipt/${saleId}`
    });
  } catch (err) {
    console.error(err);
    next(err);
  }
});


// إرجاع منتج (زيادة الكمية)
app.post("/api/return-product", async (req, res, next) => {
  try {
    const { productId } = req.body;
    const product = await Product.findOne({ id: productId });

    if (!product) return res.status(404).json({ success: false, message: "المنتج غير موجود" });

    product.qty += 1;
    await product.save();

    res.json({ success: true, product });
  } catch (err) {
    console.error("خطأ في الإرجاع:", err);
    next(err);
  }
});

// جلب المبيعات (قائمة)
app.get("/api/sales", async (req, res, next) => {
  try {
    const sales = await Sale.find().sort({ date: -1 }).lean();
    res.json({ success: true, sales });
  } catch (err) {
    next(err);
  }
});

// جلب تفاصيل عملية بيع

app.get("/test", async (req, res, next) => {
  res.json({ success: true, time: new Date().toISOString() });
});

app.get("/api/sales/:id", async (req, res, next) => {
  try {
    const sale = await Sale.findOne({ id: req.params.id }).lean();
    if (!sale) return res.status(404).json({ success: false, message: "عملية البيع غير موجودة" });
    res.json({ success: true, sale });
  } catch (err) {
    next(err);
  }
});

// 3) الفاتورة المصورة PNG (كما هي من مشروعك)
app.get("/receipt/:id", async (req, res, next) => {
  try {
    const sale = await Sale.findOne({ id: req.params.id }).lean();
    if (!sale) {
      return res.status(404).send("وصل غير موجود");
    }

    const canvas = createCanvas(500, 700);
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.font = "18px Cairo-Regular";
    ctx.fillStyle = "#222";
    ctx.textAlign = "right";
    ctx.direction = "rtl";

    let y = 40;

    ctx.font = "24px Cairo-Regular";
    ctx.fillText(`🛍️ ${app.locals.projectName} - وصل بيع رسمي`, canvas.width - 20, y);
    y += 30;

    ctx.font = "16px Cairo-Regular";
    ctx.fillText(`📌 رقم الطلب: ${sale.orderNo}`, canvas.width - 20, y);
    y += 25;
    ctx.fillText(`📆 التاريخ: ${new Date(sale.date).toLocaleString("ar-EG")}`, canvas.width - 20, y);
    y += 25;
    ctx.fillText(`💳 طريقة الدفع: ${sale.paymentMethod}`, canvas.width - 20, y);
    y += 40;

    let total = 0;
    ctx.font = "16px Cairo-Regular";
    ctx.fillText("🧾 تفاصيل الطلب:", canvas.width - 20, y);
    y += 25;

    sale.items.forEach((item) => {
      const line = `${item.name} - ${item.qty} × ${item.priceOut} = ${item.qty * item.priceOut} دينار`;
      ctx.fillText(line, canvas.width - 20, y);
      total += item.qty * item.priceOut;
      y += 25;
    });

    y += 20;
    ctx.font = "18px Cairo-Regular";
    ctx.fillText(`💰 المجموع الكلي: ${total.toLocaleString()} دينار`, canvas.width - 20, y);
    y += 30;

    ctx.font = "14px Cairo-Regular";
    ctx.fillText("✨ شكرًا لتعاملكم معنا", canvas.width - 20, y);

    res.setHeader("Content-Type", "image/png");
    canvas.pngStream().pipe(res);
  } catch (err) {
    next(err);
  }
});

// 4) الإحصائيات Stats

// بيانات التجميع للأكثر مبيعاً
app.get("/api/stats", async (req, res, next) => {
  try {
    const data = await Sale.aggregate([
      { $unwind: "$items" },
      { $group: { _id: { $ifNull: ["$items.name", "غير معروف"] }, totalQty: { $sum: "$items.qty" } } },
      { $sort: { totalQty: -1 } },
    ]);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// نفس فكرة /stats-data القديمة لإرجاع labels/values مباشرة للرسم
app.get("/api/stats-data", async (req, res, next) => {
  try {
    const data = await Sale.aggregate([
      { $unwind: "$items" },
      { $group: { _id: { $ifNull: ["$items.name", "غير معروف"] }, totalQty: { $sum: "$items.qty" } } },
      { $sort: { totalQty: -1 } },
    ]);

    const labels = data.map((d) => d._id);
    const values = data.map((d) => d.totalQty);

    res.json({ labels, values });
  } catch (err) {
    next(err);
  }
});

// 5) التنبيهات Notifications

app.get("/api/notifications", async (req, res, next) => {
  try {
    const limitDays = parseInt(req.query.limit, 10) || 14;
    const now = new Date();
    const threshold = new Date(now.getTime() - limitDays * 24 * 60 * 60 * 1000);

    const products = await Product.find().lean();
    const lowStock = products.filter((p) => (p.qty || 0) < 5);
    const inactive = products.filter((p) => !p.lastSold || new Date(p.lastSold) <= threshold);
    const expired = products.filter((p) => p.expiryDate && new Date(p.expiryDate) < now);

    res.json({ lowStock, inactive, expired, limitDays });
  } catch (err) {
    next(err);
  }
});

app.get("/api/notifications-count", async (req, res, next) => {
  try {
    const now = new Date();
    const limitDays = 14;
    const threshold = new Date(now.getTime() - limitDays * 24 * 60 * 60 * 1000);

    const products = await Product.find().lean();

    const lowStock = products.filter((p) => (p.qty || 0) < 5);
    const inactive = products.filter((p) => !p.lastSold || new Date(p.lastSold) < threshold);
    const expired = products.filter((p) => p.expiryDate && new Date(p.expiryDate) < now);

    const total = lowStock.length + inactive.length + expired.length;

    res.json({ count: total });
  } catch (err) {
    next(err);
  }
});

// 6) التقارير Reports

// تقرير أسبوعي PDF (كما هو)
app.get("/reports/week", async (req, res, next) => {
  try {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const weekSales = await Sale.find({ date: { $gte: weekAgo } }).lean();

    res.setHeader("Content-Type", "application/pdf");
    const doc = new PDFDocument({ margin: 40 });
    doc.pipe(res);

    doc.registerFont("arabic", path.join(__dirname, "public", "fonts", "Cairo-Regular.ttf"));
    doc.font("arabic");
    doc.text(" ", { align: "right" });

    doc.fontSize(18).text(reverseArabic("📊 تقرير مبيعات الأسبوع"), { align: "center" }).moveDown();

    weekSales.forEach((s) => {
      doc.fontSize(12)
        .text(reverseArabic(`رقم الطلب: ${s.orderNo}`), { align: "right" })
        .text(reverseArabic(`تاريخ: ${new Date(s.date).toLocaleString("ar-EG")}`), { align: "right" });

      s.items.forEach((item) => {
        const line = `${item.name} – ${item.qty} × ${item.priceOut} = ${item.qty * item.priceOut} دينار`;
        doc.text(reverseArabic(line), { align: "right" });
      });

      doc.moveDown();
    });

    const totalProfit = weekSales.reduce((acc, sale) => {
      return acc + sale.items.reduce((sum, item) => sum + (item.priceOut * item.qty), 0);
    }, 0);

    doc.fontSize(14).text(
      reverseArabic(`💰 إجمالي المبيعات لهذا الأسبوع: ${totalProfit.toLocaleString()} دينار`),
      { align: "right" }
    );

    doc.end();
  } catch (err) {
    next(err);
  }
});


app.get("/reports/month", async (req, res, next) => {
  try {
    // التاريخ قبل شهر من الآن
    const monthAgo = new Date();
    monthAgo.setMonth(monthAgo.getMonth() - 1);

    // جلب المبيعات من آخر شهر
    const monthSales = await Sale.find({ date: { $gte: monthAgo } }).lean();

    res.setHeader("Content-Type", "application/pdf");
    const doc = new PDFDocument({ margin: 40 });
    doc.pipe(res);

    // خط عربي
    doc.registerFont("arabic", path.join(__dirname, "public", "fonts", "Cairo-Regular.ttf"));
    doc.font("arabic");
    doc.text(" ", { align: "right" });

    // عنوان التقرير
    doc.fontSize(18)
      .text(reverseArabic("📊 تقرير مبيعات الشهر"), { align: "center" })
      .moveDown();

    // تفاصيل كل عملية بيع
    monthSales.forEach((s) => {
      doc.fontSize(12)
        .text(reverseArabic(`رقم الطلب: ${s.orderNo}`), { align: "right" })
        .text(reverseArabic(`تاريخ: ${new Date(s.date).toLocaleString("ar-EG")}`), { align: "right" });

      s.items.forEach((item) => {
        const line = `${item.name} – ${item.qty} × ${item.priceOut} = ${item.qty * item.priceOut} دينار`;
        doc.text(reverseArabic(line), { align: "right" });
      });

      doc.moveDown();
    });

    // حساب الإجمالي
    const totalProfit = monthSales.reduce((acc, sale) => {
      return acc + sale.items.reduce((sum, item) => sum + (item.priceOut * item.qty), 0);
    }, 0);

    doc.fontSize(14).text(
      reverseArabic(`💰 إجمالي المبيعات لهذا الشهر: ${totalProfit.toLocaleString()} دينار`),
      { align: "right" }
    );

    doc.end();
  } catch (err) {
    next(err);
  }
});





// 7) الأرباح والخسائر Profit
app.get("/api/profit", async (req, res, next) => {
  try {
    const [products, sales] = await Promise.all([Product.find().lean(), Sale.find().lean()]);

    const totalBuy = products.reduce((acc, p) => acc + (p.priceIn || 0) * (p.qty || 0), 0);

    const totalSell = sales.reduce((acc, sale) => {
      return (
        acc +
        sale.items.reduce((sum, item) => sum + (item.priceOut || 0) * (item.qty || 0), 0)
      );
    }, 0);

    const profit = totalSell - totalBuy;

    // ربح يومي للشهر (اختياري لرسوم)
    const profitByDay = {};
    sales.forEach((sale) => {
      const date = new Date(sale.date);
      const dateStr = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
      const dailyProfit = sale.items.reduce((sum, item) => {
        const inP = item.priceIn || 0;
        const outP = item.priceOut || 0;
        const qty = item.qty || 0;
        return sum + (outP - inP) * qty;
      }, 0);
      profitByDay[dateStr] = (profitByDay[dateStr] || 0) + dailyProfit;
    });

    res.json({ totalBuy, totalSell, profit, profitByDay });
  } catch (err) {
    next(err);
  }
});

// 8) بحث ذكي صريح
app.get("/api/search/products", async (req, res, next) => {
  try {
    const { q, barcode, category, status } = req.query;
    const now = new Date();
    const filter = {};

    if (q) filter.name = { $regex: q, $options: "i" };
    if (barcode) filter.barcode = barcode;
    if (category) filter.category = category;

    let products = await Product.find(filter).lean();

    if (status === "low") products = products.filter((p) => (p.qty || 0) < 5);
    if (status === "expired") products = products.filter((p) => p.expiryDate && new Date(p.expiryDate) < now);
    if (status === "in-stock") products = products.filter((p) => (p.qty || 0) > 0);

    res.json({ products });
  } catch (err) {
    next(err);
  }
});

// جلب الإعدادات
app.get('/api/settings', async (req, res) => {
  try {
    const settings = await Setting.find().lean();
    res.json({ passwords: settings });
  } catch (err) {
    console.error('خطأ في جلب الإعدادات:', err);
    res.status(500).json({ message: 'خطأ في السيرفر' });
  }
});

// تحديث الإعدادات
app.patch('/api/settings', async (req, res) => {
  try {
    const { passwords } = req.body;
    if (!Array.isArray(passwords)) {
      return res.status(400).json({ message: 'صيغة البيانات غير صحيحة' });
    }

    for (const row of passwords) {
      await Setting.updateOne(
        { route: row.route },
        { $set: { name: row.name, password: row.password } },
        { upsert: true }
      );
    }

    res.json({ success: true });
  } catch (err) {
    console.error('خطأ في تحديث الإعدادات:', err);
    res.status(500).json({ message: 'خطأ في السيرفر' });
  }
});


app.get('/api/settings/init', async (req, res) => {
try {
  await Setting.insertMany([
  { route: '/reports', name: 'صفحة الإحصائيات', password: '' },
  { route: '/profits', name: 'صفحة الأرباح', password: '' },
  { route: '/settings', name: 'صفحة الإعدادات', password: '' },
  { route: '/statements', name: 'صفحة الإحصائيات', password: '' }
]);
res.json({ success: true });
} catch (err) {
  console.error('خطأ في تهيئة الإعدادات:', err);
  res.status(500).json({ message: 'خطأ في السيرفر' });
}
});




// app.use(express.static(path.join(__dirname, 'dist')));

// // أي مسار غير API يرجع index.html
// app.get('*', (req, res) => {
//   res.sendFile(path.join(__dirname, 'dist', 'index.html'));
// });


app.get("/new-keyboard", (req, res) => {
 res.json({ key: "myyyyyyy new keyyyyyyyboard", fuck: "fuckkkkkk you omer, son of the bitch", thanks : "thank mr ahmed soooooooooooood muchs"})
});

// معالجة أخطاء بسيطة
app.use((err, req, res, next) => {
  console.error("API Error:", err);
  res.status(500).json({ success: false, message: "خطأ في السيرفر", error: err.message });
});

// تشغيل السيرفر
app.listen(PORT, () => {
  console.log(`🚀 API running at http://localhost:${PORT}`);
});
