import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { SalesService } from '../../services/salesService.ts';
import { requireAuth } from '../../middleware/auth.ts';

export const salesAdminRouter = Router();

salesAdminRouter.use(requireAuth);

// 1. Customers
salesAdminRouter.get('/customers', (req: Request, res: Response) => {
  const customers = SalesService.getCustomers();
  res.json({ success: true, data: customers });
});

salesAdminRouter.get('/customers/:id', (req: Request, res: Response) => {
  const customer = SalesService.getCustomerById(req.params.id);
  if (!customer) {
    return res.status(404).json({ success: false, error: 'العميل غير موجود' });
  }
  res.json({ success: true, data: customer });
});

salesAdminRouter.post('/customers', (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(2, 'اسم العميل مطلوب'),
    phone: z.string().min(6, 'رقم هاتف العميل مطلوب'),
    email: z.string().email('صيغة البريد الإلكتروني غير صحيحة').optional().or(z.literal('')),
    address: z.string().optional(),
    notes: z.string().optional(),
    creditLimit: z.number().min(0).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  const newCustomer = SalesService.createCustomer(parsed.data);
  res.status(201).json({ success: true, data: newCustomer });
});

salesAdminRouter.patch('/customers/:id', (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    address: z.string().optional(),
    notes: z.string().optional(),
    creditLimit: z.number().min(0).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  const updated = SalesService.updateCustomer(req.params.id, parsed.data);
  res.json({ success: true, data: updated });
});

// 2. Sales Invoices List & Details
salesAdminRouter.get('/sales-invoices', (req: Request, res: Response) => {
  const { customerId, status } = req.query;
  const invoices = SalesService.getSalesInvoices({
    customerId: customerId as string | undefined,
    status: status as string | undefined,
  });

  res.json({ success: true, data: invoices });
});

salesAdminRouter.get('/sales-invoices/:id', (req: Request, res: Response) => {
  const invoice = SalesService.getSalesInvoiceById(req.params.id);
  if (!invoice) {
    return res.status(404).json({ success: false, error: 'فاتورة المبيعات غير موجودة' });
  }

  res.json({ success: true, data: invoice });
});

// 3. Create Draft Sales Invoice
salesAdminRouter.post('/sales-invoices', (req: Request, res: Response) => {
  const schema = z.object({
    customerId: z.string().min(1, 'العميل مطلوب'),
    invoiceDate: z.string().min(1, 'تاريخ الفاتورة مطلوب'),
    dueDate: z.string().optional(),
    currency: z.string().default('USD'),
    exchangeRate: z.number().positive().default(1.0),
    discount: z.number().min(0).optional(),
    notes: z.string().optional(),
    items: z.array(z.object({
      variantId: z.string().min(1, 'نسخة الهاتف مطلوبة'),
      quantity: z.number().int().positive('الكمية يجب أن تكون أكبر من صفر'),
      unitPrice: z.number().min(0, 'سعر البيع لا يمكن أن يكون سالباً').optional(),
      discount: z.number().min(0).optional(),
    })).min(1, 'يجب إضافة هاتف واحد على الأقل في الفاتورة'),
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
    const draft = SalesService.createDraftInvoice(parsed.data, req.user?.userId);
    res.status(201).json({
      success: true,
      data: draft,
      message: 'تم إنشاء مسودة فاتورة المبيعات بنجاح',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});

// 4. Post Sales Invoice (اعتماد الفاتورة وفحص المخزون واحتساب الأرباح)
salesAdminRouter.post('/sales-invoices/:id/post', (req: Request, res: Response) => {
  try {
    const posted = SalesService.postInvoice(req.params.id, req.user?.userId);
    res.json({
      success: true,
      data: posted,
      message: 'تم اعتماد فاتورة المبيعات وخصم المخزون واحتساب الأرباح بنجاح',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});

// 5. Cancel Sales Invoice
salesAdminRouter.post('/sales-invoices/:id/cancel', (req: Request, res: Response) => {
  const schema = z.object({
    reason: z.string().min(3, 'سبب الإلغاء مطلوب'),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  try {
    const cancelled = SalesService.cancelInvoice(req.params.id, parsed.data.reason, req.user?.userId);
    res.json({
      success: true,
      data: cancelled,
      message: 'تم إلغاء فاتورة البيع وإعادة الأجهزة للمخزون بنجاح',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});
