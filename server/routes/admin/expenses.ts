import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { ExpenseService } from '../../services/expenseService.ts';
import { requireAuth } from '../../middleware/auth.ts';

export const expensesAdminRouter = Router();

expensesAdminRouter.use(requireAuth);

// 1. Categories
expensesAdminRouter.get('/expense-categories', (req: Request, res: Response) => {
  const categories = ExpenseService.getCategories();
  res.json({ success: true, data: categories });
});

expensesAdminRouter.post('/expense-categories', (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(2, 'الاسم بالإنجليزية مطلوب'),
    nameAr: z.string().min(2, 'الاسم بالعربية مطلوب'),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  const category = ExpenseService.createCategory(parsed.data);
  res.status(201).json({ success: true, data: category });
});

// 2. Cash Accounts
expensesAdminRouter.get('/cash-accounts', (req: Request, res: Response) => {
  const accounts = ExpenseService.getCashAccounts();
  res.json({ success: true, data: accounts });
});

expensesAdminRouter.post('/cash-accounts', (req: Request, res: Response) => {
  const schema = z.object({
    name: z.string().min(2, 'اسم الصندوق أو الحساب مطلوب'),
    currency: z.string().default('USD'),
    initialBalance: z.number().min(0, 'الرصيد الافتتاحي لا يمكن أن يكون سالباً'),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message });
  }

  const account = ExpenseService.createCashAccount(parsed.data);
  res.status(201).json({ success: true, data: account });
});

// 3. Expenses List & Creation
expensesAdminRouter.get('/expenses', (req: Request, res: Response) => {
  const { categoryId, cashAccountId, startDate, endDate } = req.query;
  const expenses = ExpenseService.getExpenses({
    categoryId: categoryId as string | undefined,
    cashAccountId: cashAccountId as string | undefined,
    startDate: startDate as string | undefined,
    endDate: endDate as string | undefined,
  });

  res.json({ success: true, data: expenses });
});

expensesAdminRouter.post('/expenses', (req: Request, res: Response) => {
  const schema = z.object({
    categoryId: z.string().min(1, 'تصنيف المصروف مطلوب'),
    amount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
    currency: z.string().default('USD'),
    exchangeRate: z.number().positive().default(1.0),
    paymentMethod: z.string().default('CASH'),
    cashAccountId: z.string().optional(),
    description: z.string().min(3, 'بيان أو وصف المصروف مطلوب'),
    receiptUrl: z.string().optional(),
    expenseDate: z.string().min(1, 'تاريخ المصروف مطلوب'),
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
    const expense = ExpenseService.createExpense(parsed.data, req.user?.userId);
    res.status(201).json({
      success: true,
      data: expense,
      message: 'تم قيد المصروف وخصمه من الصندوق بنجاح',
    });
  } catch (error: unknown) {
    const err = error as Error;
    res.status(400).json({ success: false, error: err.message });
  }
});
