import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { InventoryService } from '../../services/inventoryService.ts';
import { requireAuth } from '../../middleware/auth.ts';

export const productsAdminRouter = Router();

// Apply auth to all admin product routes
productsAdminRouter.use(requireAuth);

// 1. Brands
productsAdminRouter.get('/brands', (req: Request, res: Response) => {
  const brands = InventoryService.getBrands();
  res.json({ success: true, data: brands });
});

productsAdminRouter.post('/brands', (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(2, 'اسم الماركة بالإنجليزية مطلوب'),
    nameAr: z.string().min(2, 'اسم الماركة بالعربية مطلوب'),
    logoUrl: z.string().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  const brand = InventoryService.createBrand(parsed.data);
  res.status(201).json({ success: true, data: brand });
});

productsAdminRouter.delete('/brands/:id', (req: Request, res: Response) => {
  try {
    const result = InventoryService.deleteBrand(req.params.id);
    return res.json({ success: true, data: result, message: 'تم حذف العلامة التجارية بنجاح' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'تعذر حذف العلامة التجارية';
    const status = message === 'العلامة التجارية غير موجودة' ? 404 : 409;
    return res.status(status).json({ success: false, error: message });
  }
});

// 2. Products List & Creation
productsAdminRouter.get('/products', (req: Request, res: Response) => {
  const { brandId, search, isPublished } = req.query;

  const products = InventoryService.getProducts({
    brandId: brandId as string | undefined,
    search: search as string | undefined,
    isPublished: isPublished !== undefined ? isPublished === 'true' : undefined,
    includeArchived: true,
  });

  res.json({ success: true, data: products });
});

productsAdminRouter.get('/products/:id', (req: Request, res: Response) => {
  const product = InventoryService.getProductById(req.params.id);
  if (!product) {
    return res.status(404).json({ success: false, error: 'المنتج غير موجود' });
  }

  res.json({ success: true, data: product });
});

productsAdminRouter.post('/products', (req: Request, res: Response) => {
  const schema = z.object({
    brandId: z.string().min(1, 'العلامة التجارية مطلوبة'),
    name: z.string().min(2, 'اسم الهاتف مطلوب'),
    model: z.string().min(1, 'رقم الموديل مطلوب'),
    description: z.string().optional(),
    specifications: z.record(z.string(), z.string()).optional(),
    imageUrl: z.string().url('رابط الصورة غير صالح').optional(),
    isPublished: z.boolean().optional(),
    variants: z.array(z.object({
      storageCapacity: z.string().min(1, 'سعة التخزين مطلوبة'),
      color: z.string().min(1, 'اللون مطلوب'),
      sku: z.string().min(2, 'رمز SKU مطلوب'),
      salePrice: z.number().positive('سعر البيع يجب أن يكون أكبر من صفر'),
      costPrice: z.number().min(0).optional(),
      initialStock: z.number().int().min(0).optional(),
      alertThreshold: z.number().int().min(0).optional(),
    })).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues[0]?.message,
      details: parsed.error.issues,
    });
  }

  const newProduct = InventoryService.createProduct(parsed.data, req.user?.userId);
  res.status(201).json({ success: true, data: newProduct });
});

productsAdminRouter.patch('/products/:id', (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().optional(),
    model: z.string().optional(),
    description: z.string().optional(),
    specifications: z.record(z.string(), z.string()).optional(),
    imageUrl: z.string().url('رابط الصورة غير صالح').optional().or(z.literal('')),
    isPublished: z.boolean().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  const updated = InventoryService.updateProduct(req.params.id, parsed.data);
  res.json({ success: true, data: updated });
});

// Archive and restore a phone without deleting its history or related records.
productsAdminRouter.patch('/products/:id/archive', (req: Request, res: Response) => {
  const parsed = z.object({ archived: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: 'قيمة الأرشفة غير صحيحة' });
  }

  try {
    const result = InventoryService.setProductArchived(req.params.id, parsed.data.archived);
    return res.json({
      success: true,
      data: result,
      message: parsed.data.archived ? 'تمت أرشفة الهاتف بنجاح' : 'تمت استعادة الهاتف بنجاح',
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'تعذر تحديث حالة الهاتف';
    return res.status(message === 'الهاتف غير موجود' ? 404 : 400).json({ success: false, error: message });
  }
});

// 3. Stock Movements History
productsAdminRouter.get('/inventory/movements', (req: Request, res: Response) => {
  const { variantId, limit } = req.query;
  const movements = InventoryService.getStockMovements({
    variantId: variantId as string | undefined,
    limit: limit ? parseInt(limit as string, 10) : 50,
  });

  res.json({ success: true, data: movements });
});

// 4. Low Stock Alerts
productsAdminRouter.get('/inventory/low-stock', (req: Request, res: Response) => {
  const alerts = InventoryService.getLowStockAlerts();
  res.json({ success: true, data: alerts });
});

// 5. Inventory Audit & Reconciliation (الجرد الفعلي والتسوية)
productsAdminRouter.post('/inventory/audit', (req: Request, res: Response) => {
  const schema = z.object({
    variantId: z.string().min(1, 'معرف نسخة المنتج مطلوب'),
    actualCount: z.number().int().min(0, 'العدد الفعلي لا يمكن أن يكون سالباً'),
    reason: z.string().min(3, 'سبب الجرد والتسوية مطلوب'),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  try {
    const result = InventoryService.performInventoryAudit(
      parsed.data.variantId,
      parsed.data.actualCount,
      parsed.data.reason,
      req.user?.userId
    );
    res.json({ success: true, data: result, message: 'تم حفظ تسوية الجرد وتسجيل حركة المخزون بنجاح' });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});
