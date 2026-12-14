import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PurchaseService } from '../../services/purchaseService.ts';
import { requireAuth } from '../../middleware/auth.ts';

export const purchasesAdminRouter = Router();

purchasesAdminRouter.use(requireAuth);

// 1. Suppliers
purchasesAdminRouter.get('/suppliers', (req: Request, res: Response) => {
  const suppliers = PurchaseService.getSuppliers();
  res.json({ success: true, data: suppliers });
});

purchasesAdminRouter.get('/suppliers/:id', (req: Request, res: Response) => {
  const supplier = PurchaseService.getSupplierById(req.params.id);
  if (!supplier) {
    return res.status(404).json({ success: false, error: 'المورد غير موجود' });
  }
  res.json({ success: true, data: supplier });
});

purchasesAdminRouter.post('/suppliers', (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(2, 'اسم المورد مطلوب'),
    phone: z.string().min(6, 'رقم هاتف المورد مطلوب'),
    email: z.string().email('صيغة البريد الإلكتروني غير صحيحة').optional().or(z.literal('')),
    address: z.string().optional(),
    notes: z.string().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  const newSupplier = PurchaseService.createSupplier(parsed.data);
  res.status(201).json({ success: true, data: newSupplier });
});

purchasesAdminRouter.patch('/suppliers/:id', (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    address: z.string().optional(),
    notes: z.string().optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  const updated = PurchaseService.updateSupplier(req.params.id, parsed.data);
  res.json({ success: true, data: updated });
});

// 2. Purchase Invoices List & Details
purchasesAdminRouter.get('/purchase-invoices', (req: Request, res: Response) => {
  const { supplierId, status } = req.query;
  const invoices = PurchaseService.getPurchaseInvoices({
    supplierId: supplierId as string | undefined,
    status: status as string | undefined,
  });

  res.json({ success: true, data: invoices });
});

purchasesAdminRouter.get('/purchase-invoices/:id', (req: Request, res: Response) => {
  const invoice = PurchaseService.getPurchaseInvoiceById(req.params.id);
  if (!invoice) {
    return res.status(404).json({ success: false, error: 'فاتورة الشراء غير موجودة' });
  }

  res.json({ success: true, data: invoice });
});

// 3. Create Draft Purchase Invoice
purchasesAdminRouter.post('/purchase-invoices', (req: Request, res: Response) => {
  const schema = z.object({
    supplierId: z.string().min(1, 'المورد مطلوب'),
    invoiceDate: z.string().min(1, 'تاريخ الفاتورة مطلوب'),
    dueDate: z.string().optional(),
    currency: z.string().default('USD'),
    exchangeRate: z.number().positive().default(1.0),
    discount: z.number().min(0).optional(),
    extraCosts: z.number().min(0).optional(),
    notes: z.string().optional(),
    items: z.array(z.object({
      variantId: z.string().min(1, 'نسخة الهاتف مطلوبة'),
      quantity: z.number().int().positive('الكمية يجب أن تكون أكبر من صفر'),
      unitCost: z.number().min(0, 'التكلفة لا يمكن أن تكون سالبة'),
      discount: z.number().min(0).optional(),
    })).min(1, 'يجب إضافة بند واحد على الأقل في الفاتورة'),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues[0]?.message,
      details: parsed.error.issues,
    });
  }

  try {
    const draft = PurchaseService.createDraftInvoice(parsed.data, req.user?.userId);
    res.status(201).json({
      success: true,
      data: draft,
      message: 'تم إنشاء مسودة فاتورة الشراء بنجاح',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});

// 4. Post Invoice (اعتماد الفاتورة رسمياً وإدخالها في المخزون والذمم)
purchasesAdminRouter.post('/purchase-invoices/:id/post', (req: Request, res: Response) => {
  try {
    const postedInvoice = PurchaseService.postInvoice(req.params.id, req.user?.userId);
    res.json({
      success: true,
      data: postedInvoice,
      message: 'تم اعتماد فاتورة الشراء، وزيادة المخزون، وتحديث ذمة المورد بنجاح',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});

// 5. Cancel Invoice
purchasesAdminRouter.post('/purchase-invoices/:id/cancel', (req: Request, res: Response) => {
  const schema = z.object({
    reason: z.string().min(3, 'سبب الإلغاء مطلوب'),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  try {
    const cancelled = PurchaseService.cancelInvoice(req.params.id, parsed.data.reason, req.user?.userId);
    res.json({
      success: true,
      data: cancelled,
      message: 'تم إلغاء الفاتورة وتوثيق الإلغاء بنجاح',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});
