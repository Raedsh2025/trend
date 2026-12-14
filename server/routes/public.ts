import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { generateSecureId } from '../lib/auth.ts';

export const publicRouter = Router();

// 1. Public Company Settings & Currency Info (Safe Public View)
publicRouter.get('/settings', (req: Request, res: Response) => {
  const settings = db.prepare(`
    SELECT company_name, phone, whatsapp, email, address, base_currency, exchange_rate_usd_to_syp
    FROM company_settings
    WHERE id = 1
  `).get();

  res.json({ success: true, data: settings });
});

// 2. Public Brands List
publicRouter.get('/brands', (req: Request, res: Response) => {
  const brands = db.prepare(`
    SELECT id, name, name_ar, logo_url
    FROM brands
    WHERE is_active = 1
    ORDER BY name_ar ASC
  `).all();

  res.json({ success: true, data: brands });
});

// 3. Public Products List (STRICT SECURITY: Never exposes cost_price, supplier, or internal data)
publicRouter.get('/products', (req: Request, res: Response) => {
  const { brandId, search, storage, inStockOnly, sort } = req.query;

  let sql = `
    SELECT p.id, p.name, p.model, p.description, p.specifications, p.created_at,
           b.id as brand_id, b.name as brand_name, b.name_ar as brand_name_ar,
           MIN(v.sale_price) as min_price,
           MAX(v.sale_price) as max_price,
           SUM(v.current_stock) as total_stock
    FROM products p
    JOIN brands b ON p.brand_id = b.id
    JOIN product_variants v ON p.id = v.product_id
    WHERE p.is_published = 1 AND p.is_archived = 0 AND v.is_available = 1
  `;
  const params: unknown[] = [];

  if (brandId) {
    sql += ' AND p.brand_id = ?';
    params.push(brandId);
  }

  if (search) {
    sql += ' AND (p.name LIKE ? OR p.model LIKE ? OR p.description LIKE ?)';
    const term = `%${search}%`;
    params.push(term, term, term);
  }

  if (storage) {
    sql += ' AND v.storage_capacity = ?';
    params.push(storage);
  }

  if (inStockOnly === 'true') {
    sql += ' AND v.current_stock > 0';
  }

  sql += ' GROUP BY p.id';

  // Sort
  if (sort === 'price_asc') {
    sql += ' ORDER BY min_price ASC';
  } else if (sort === 'price_desc') {
    sql += ' ORDER BY max_price DESC';
  } else {
    sql += ' ORDER BY p.created_at DESC';
  }

  const products = db.prepare(sql).all(...params) as Array<{
    id: string;
    specifications: string | null;
    total_stock: number;
  }>;

  // Attach safe variants (WITHOUT cost_price) and images
  const sanitized = products.map((prod) => {
    const variants = db.prepare(`
      SELECT id, storage_capacity, color, sku, sale_price,
             CASE WHEN current_stock > 0 THEN 1 ELSE 0 END as in_stock,
             current_stock
      FROM product_variants
      WHERE product_id = ? AND is_available = 1
      ORDER BY sale_price ASC
    `).all(prod.id);

    const images = db.prepare(`
      SELECT id, url, is_primary, alt_text
      FROM product_images
      WHERE product_id = ?
      ORDER BY sort_order ASC
    `).all(prod.id);

    return {
      ...prod,
      specifications: prod.specifications ? JSON.parse(prod.specifications) : {},
      is_available: prod.total_stock > 0,
      variants,
      images,
    };
  });

  res.json({ success: true, data: sanitized });
});

// 4. Public Product Details
publicRouter.get('/products/:id', (req: Request, res: Response) => {
  const product = db.prepare(`
    SELECT p.id, p.name, p.model, p.description, p.specifications, p.created_at,
           b.id as brand_id, b.name as brand_name, b.name_ar as brand_name_ar
    FROM products p
    JOIN brands b ON p.brand_id = b.id
    WHERE p.id = ? AND p.is_published = 1 AND p.is_archived = 0
  `).get(req.params.id) as { id: string; specifications: string | null } | undefined;

  if (!product) {
    return res.status(404).json({ success: false, error: 'الهاتف المطلوب غير موجود أو غير منشور' });
  }

  const variants = db.prepare(`
    SELECT id, storage_capacity, color, sku, sale_price,
           CASE WHEN current_stock > 0 THEN 1 ELSE 0 END as in_stock,
           current_stock
    FROM product_variants
    WHERE product_id = ? AND is_available = 1
    ORDER BY sale_price ASC
  `).all(product.id);

  const images = db.prepare(`
    SELECT id, url, is_primary, alt_text
    FROM product_images
    WHERE product_id = ?
    ORDER BY sort_order ASC
  `).all(product.id);

  res.json({
    success: true,
    data: {
      ...product,
      specifications: product.specifications ? JSON.parse(product.specifications) : {},
      variants,
      images,
    },
  });
});

// 5. Submit Quotation / Wholesale Inquiry (طلب تسعير أو تواصل)
publicRouter.post('/inquiries', (req: Request, res: Response) => {
  const schema = z.object({
    customerName: z.string().min(2, 'الاسم مطلوب'),
    phone: z.string().min(6, 'رقم الهاتف للتواصل مطلوب'),
    email: z.string().email('صيغة البريد غير صحيحة').optional().or(z.literal('')),
    requestedItemsJson: z.string().optional(),
    message: z.string().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues[0]?.message,
    });
  }

  const id = generateSecureId('inq');
  db.prepare(`
    INSERT INTO quotations_inquiries (
      id, customer_name, phone, email, requested_items_json, message, status
    ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING')
  `).run(
    id,
    parsed.data.customerName.trim(),
    parsed.data.phone.trim(),
    parsed.data.email?.trim() || null,
    parsed.data.requestedItemsJson || null,
    parsed.data.message || null
  );

  res.status(201).json({
    success: true,
    message: 'تم استلام طلبك وعرض السعر بنجاح. سيقوم فريق المبيعات بالتواصل معك فوراً لتأكيد التوفر والشحن.',
    notice: 'ملاحظة: هذا الطلب يعد طلباً مبدئياً ولا يعتبر فاتورة بيع مؤكدة حتى اعتماده من إدارة الشركة.',
  });
});
