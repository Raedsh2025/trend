import { db } from '../db/index.ts';
import { generateSecureId } from '../lib/auth.ts';
import Decimal from 'decimal.js';

export interface CreateExpenseCategoryInput {
  name: string;
  nameAr: string;
}

export interface CreateCashAccountInput {
  name: string;
  currency: string;
  initialBalance: number;
}

export interface CreateExpenseInput {
  categoryId: string;
  amount: number;
  currency?: string;
  exchangeRate?: number;
  paymentMethod?: string;
  cashAccountId?: string;
  description: string;
  receiptUrl?: string;
  expenseDate: string;
}

export class ExpenseService {
  // Expense Categories
  static getCategories() {
    return db.prepare('SELECT * FROM expense_categories WHERE is_active = 1 ORDER BY name_ar ASC').all();
  }

  static createCategory(input: CreateExpenseCategoryInput) {
    const id = generateSecureId('expcat');
    db.prepare(`
      INSERT INTO expense_categories (id, name, name_ar, is_active)
      VALUES (?, ?, ?, 1)
    `).run(id, input.name.trim(), input.nameAr.trim());

    return db.prepare('SELECT * FROM expense_categories WHERE id = ?').get(id);
  }

  // Cash Accounts
  static getCashAccounts() {
    return db.prepare('SELECT * FROM cash_accounts ORDER BY currency ASC, name ASC').all();
  }

  static getCashAccountById(id: string) {
    return db.prepare('SELECT * FROM cash_accounts WHERE id = ?').get(id);
  }

  static createCashAccount(input: CreateCashAccountInput) {
    const id = generateSecureId('acc');
    db.prepare(`
      INSERT INTO cash_accounts (id, name, currency, balance, initial_balance)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, input.name.trim(), input.currency.toUpperCase(), input.initialBalance, input.initialBalance);

    return this.getCashAccountById(id);
  }

  // Expenses Operations
  static getExpenses(filters?: { categoryId?: string; cashAccountId?: string; startDate?: string; endDate?: string }) {
    let sql = `
      SELECT e.*, c.name_ar as category_name, ca.name as cash_account_name, u.full_name as created_by_name
      FROM expenses e
      JOIN expense_categories c ON e.category_id = c.id
      LEFT JOIN cash_accounts ca ON e.cash_account_id = ca.id
      LEFT JOIN users u ON e.created_by_id = u.id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (filters?.categoryId) {
      sql += ' AND e.category_id = ?';
      params.push(filters.categoryId);
    }
    if (filters?.cashAccountId) {
      sql += ' AND e.cash_account_id = ?';
      params.push(filters.cashAccountId);
    }
    if (filters?.startDate) {
      sql += ' AND e.expense_date >= ?';
      params.push(filters.startDate);
    }
    if (filters?.endDate) {
      sql += ' AND e.expense_date <= ?';
      params.push(filters.endDate);
    }

    sql += ' ORDER BY e.expense_date DESC, e.created_at DESC';
    return db.prepare(sql).all(...params);
  }

  static createExpense(input: CreateExpenseInput, userId?: string) {
    if (input.amount <= 0) {
      throw new Error('مبلغ المصروف يجب أن يكون أكبر من صفر');
    }

    return db.transaction(() => {
      const expenseId = generateSecureId('exp');
      const currency = input.currency || 'USD';
      const exchangeRate = input.exchangeRate || 1.0;

      const amountDec = new Decimal(input.amount);
      const rateDec = new Decimal(exchangeRate);
      const amountInBaseCurrency = currency === 'USD' ? amountDec.toNumber() : amountDec.dividedBy(rateDec).toNumber();

      // Deduct from cash account if linked
      if (input.cashAccountId) {
        const cashAcc = db.prepare('SELECT id, balance FROM cash_accounts WHERE id = ?').get(input.cashAccountId) as { id: string; balance: number } | undefined;
        if (!cashAcc) {
          throw new Error('الصندوق أو الحساب النقدي المحدد غير موجود');
        }

        if (cashAcc.balance < input.amount) {
          throw new Error(
            `رصيد الصندوق الحالي (${cashAcc.balance}) غير كافٍ لتسجيل هذا المصروف بقيمة (${input.amount})`
          );
        }

        db.prepare(`
          UPDATE cash_accounts
          SET balance = balance - ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(input.amount, input.cashAccountId);
      }

      db.prepare(`
        INSERT INTO expenses (
          id, category_id, amount, currency, exchange_rate, amount_in_base_currency,
          payment_method, cash_account_id, description, receipt_url, created_by_id, expense_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        expenseId,
        input.categoryId,
        input.amount,
        currency,
        exchangeRate,
        amountInBaseCurrency,
        input.paymentMethod || 'CASH',
        input.cashAccountId || null,
        input.description.trim(),
        input.receiptUrl || null,
        userId || null,
        input.expenseDate
      );

      // Audit Log
      db.prepare(`
        INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details)
        VALUES (?, ?, 'EXPENSE_RECORDED', 'EXPENSE', ?, ?)
      `).run(
        generateSecureId('aud'),
        userId || null,
        expenseId,
        JSON.stringify({
          amount: input.amount,
          currency,
          description: input.description,
          cashAccountId: input.cashAccountId,
        })
      );

      return db.prepare(`
        SELECT e.*, c.name_ar as category_name, ca.name as cash_account_name
        FROM expenses e
        JOIN expense_categories c ON e.category_id = c.id
        LEFT JOIN cash_accounts ca ON e.cash_account_id = ca.id
        WHERE e.id = ?
      `).get(expenseId);
    })();
  }
}
