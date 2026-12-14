import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PaymentService } from '../../services/paymentService.ts';
import { requireAuth } from '../../middleware/auth.ts';

export const paymentsAdminRouter = Router();

paymentsAdminRouter.use(requireAuth);

// 1. Payments List & Details
paymentsAdminRouter.get('/payments', (req: Request, res: Response) => {
  const { type, partyType, customerId, supplierId } = req.query;
  const payments = PaymentService.getPayments({
    type: type as string | undefined,
    partyType: partyType as string | undefined,
    customerId: customerId as string | undefined,
    supplierId: supplierId as string | undefined,
  });

  res.json({ success: true, data: payments });
});

paymentsAdminRouter.get('/payments/:id', (req: Request, res: Response) => {
  const payment = PaymentService.getPaymentById(req.params.id);
  if (!payment) {
    return res.status(404).json({ success: false, error: 'سند الدفع غير موجود' });
  }

  res.json({ success: true, data: payment });
});

// 2. Create Payment (Receipt or Disbursement)
paymentsAdminRouter.post('/payments', (req: Request, res: Response) => {
  const schema = z.object({
    type: z.enum(['CUSTOMER_RECEIPT', 'SUPPLIER_PAYMENT', 'REFUND']),
    partyType: z.enum(['CUSTOMER', 'SUPPLIER']),
    customerId: z.string().optional(),
    supplierId: z.string().optional(),
    amount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
    currency: z.string().default('USD'),
    exchangeRate: z.number().positive().default(1.0),
    paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'CHECK']).default('CASH'),
    cashAccountId: z.string().optional(),
    reference: z.string().optional(),
    notes: z.string().optional(),
    paymentDate: z.string().min(1, 'تاريخ الدفعة مطلوب'),
    allocations: z.array(z.object({
      invoiceType: z.enum(['SALES', 'PURCHASE']),
      invoiceId: z.string().min(1),
      amount: z.number().positive('مبلغ التخصيص يجب أن يكون أكبر من صفر'),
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

  try {
    const payment = PaymentService.createPayment(parsed.data, req.user?.userId);
    res.status(201).json({
      success: true,
      data: payment,
      message: 'تم تسجيل سند الدفعة وتحديث الذمم والحسابات بنجاح',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});

// 3. Customer Statement of Account
paymentsAdminRouter.get('/customers/:id/statement', (req: Request, res: Response) => {
  try {
    const statement = PaymentService.getCustomerStatement(req.params.id);
    res.json({ success: true, data: statement });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(404).json({ success: false, error: err.message });
  }
});

// 4. Supplier Statement of Account
paymentsAdminRouter.get('/suppliers/:id/statement', (req: Request, res: Response) => {
  try {
    const statement = PaymentService.getSupplierStatement(req.params.id);
    res.json({ success: true, data: statement });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(404).json({ success: false, error: err.message });
  }
});

// 5. Receivables & Payables Aging
paymentsAdminRouter.get('/reports/aging', (req: Request, res: Response) => {
  const aging = PaymentService.getAgingReport();
  res.json({ success: true, data: aging });
});
