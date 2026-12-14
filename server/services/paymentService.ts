import { db } from '../db/index.ts';
import { generateSecureId } from '../lib/auth.ts';
import Decimal from 'decimal.js';

export interface PaymentAllocationInput {
  invoiceType: 'SALES' | 'PURCHASE';
  invoiceId: string;
  amount: number;
}

export interface CreatePaymentInput {
  type: 'CUSTOMER_RECEIPT' | 'SUPPLIER_PAYMENT' | 'REFUND';
  partyType: 'CUSTOMER' | 'SUPPLIER';
  customerId?: string;
  supplierId?: string;
  amount: number;
  currency?: string;
  exchangeRate?: number;
  paymentMethod?: 'CASH' | 'BANK_TRANSFER' | 'CHECK';
  cashAccountId?: string;
  reference?: string;
  notes?: string;
  paymentDate: string;
  allocations?: PaymentAllocationInput[];
}

export class PaymentService {
  // Generate Unique Sequential Payment Number
  static generatePaymentNumber(type: 'CUSTOMER_RECEIPT' | 'SUPPLIER_PAYMENT' | 'REFUND'): string {
    const year = new Date().getFullYear();
    const prefix = type === 'CUSTOMER_RECEIPT' ? 'REC' : type === 'SUPPLIER_PAYMENT' ? 'PAY' : 'REF';
    const countRow = db.prepare(`
      SELECT COUNT(*) as count FROM payments WHERE payment_number LIKE ?
    `).get(`${prefix}-${year}-%`) as { count: number };

    const nextSeq = (countRow.count + 1).toString().padStart(4, '0');
    return `${prefix}-${year}-${nextSeq}`;
  }

  // Create Payment with Optional Allocations
  static createPayment(input: CreatePaymentInput, userId?: string) {
    if (input.amount <= 0) {
      throw new Error('مبلغ السند يجب أن يكون أكبر من صفر');
    }

    if (input.partyType === 'CUSTOMER' && !input.customerId) {
      throw new Error('يجب تحديد العميل لسند القبض');
    }

    if (input.partyType === 'SUPPLIER' && !input.supplierId) {
      throw new Error('يجب تحديد المورد لسند الصرف');
    }

    return db.transaction(() => {
      const paymentId = generateSecureId('pay');
      const paymentNumber = this.generatePaymentNumber(input.type);
      const currency = input.currency || 'USD';
      const exchangeRate = input.exchangeRate || 1.0;

      // Base currency is USD
      const amountDec = new Decimal(input.amount);
      const rateDec = new Decimal(exchangeRate);
      const amountInBaseCurrency = currency === 'USD' ? amountDec.toNumber() : amountDec.dividedBy(rateDec).toNumber();

      // 1. Insert Payment Record
      db.prepare(`
        INSERT INTO payments (
          id, payment_number, type, party_type, customer_id, supplier_id,
          amount, currency, exchange_rate, amount_in_base_currency, payment_method,
          cash_account_id, reference, notes, status, created_by_id, payment_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?)
      `).run(
        paymentId,
        paymentNumber,
        input.type,
        input.partyType,
        input.customerId || null,
        input.supplierId || null,
        input.amount,
        currency,
        exchangeRate,
        amountInBaseCurrency,
        input.paymentMethod || 'CASH',
        input.cashAccountId || null,
        input.reference || null,
        input.notes || null,
        userId || null,
        input.paymentDate
      );

      // 2. Update Cash Account Balance if specified
      if (input.cashAccountId) {
        const cashAccount = db.prepare('SELECT id, balance FROM cash_accounts WHERE id = ?').get(input.cashAccountId) as { id: string; balance: number } | undefined;
        if (cashAccount) {
          const delta = input.type === 'CUSTOMER_RECEIPT' ? input.amount : -input.amount;
          db.prepare(`
            UPDATE cash_accounts
            SET balance = balance + ?,
                updated_at = datetime('now')
            WHERE id = ?
          `).run(delta, input.cashAccountId);
        }
      }

      // 3. Process Allocations if provided
      if (input.allocations && input.allocations.length > 0) {
        this.processAllocations(paymentId, input.amount, input.allocations);
      }

      // 4. Record Audit Log
      db.prepare(`
        INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details)
        VALUES (?, ?, 'PAYMENT_CREATED', 'PAYMENT', ?, ?)
      `).run(
        generateSecureId('aud'),
        userId || null,
        paymentId,
        JSON.stringify({
          paymentNumber,
          type: input.type,
          amount: input.amount,
          currency,
          partyType: input.partyType,
        })
      );

      return this.getPaymentById(paymentId);
    })();
  }

  // Allocate Payment to Invoices
  private static processAllocations(paymentId: string, paymentAmount: number, allocations: PaymentAllocationInput[]) {
    let totalAllocatedDec = new Decimal(0);

    for (const alloc of allocations) {
      if (alloc.amount <= 0) {
        throw new Error('مبلغ التخصيص يجب أن يكون أكبر من صفر');
      }

      const allocAmountDec = new Decimal(alloc.amount);
      totalAllocatedDec = totalAllocatedDec.plus(allocAmountDec);

      if (alloc.invoiceType === 'SALES') {
        const invoice = db.prepare('SELECT * FROM sales_invoices WHERE id = ?').get(alloc.invoiceId) as {
          id: string;
          invoice_number: string;
          status: string;
          total: number;
          paid_amount: number;
          remaining_amount: number;
        } | undefined;

        if (!invoice) {
          throw new Error(`فاتورة المبيعات (${alloc.invoiceId}) غير موجودة`);
        }

        if (invoice.status !== 'POSTED') {
          throw new Error(`لا يمكن تخصيص دفعة لفاتورة مبيعات غير معتمدة (${invoice.invoice_number})`);
        }

        const remainingDec = new Decimal(invoice.remaining_amount);
        if (allocAmountDec.greaterThan(remainingDec)) {
          throw new Error(
            `مبلغ التخصيص ($${alloc.amount}) أكبر من الرصيد المتبقي على الفاتورة ${invoice.invoice_number} ($${invoice.remaining_amount})`
          );
        }

        // Update Sales Invoice
        const newPaid = new Decimal(invoice.paid_amount).plus(allocAmountDec).toNumber();
        const newRemaining = remainingDec.minus(allocAmountDec).toNumber();

        db.prepare(`
          UPDATE sales_invoices
          SET paid_amount = ?,
              remaining_amount = ?
          WHERE id = ?
        `).run(newPaid, newRemaining, invoice.id);

        // Record Allocation
        db.prepare(`
          INSERT INTO payment_allocations (
            id, payment_id, invoice_type, sales_invoice_id, allocated_amount
          ) VALUES (?, ?, 'SALES', ?, ?)
        `).run(generateSecureId('palloc'), paymentId, invoice.id, alloc.amount);
      } else {
        const invoice = db.prepare('SELECT * FROM purchase_invoices WHERE id = ?').get(alloc.invoiceId) as {
          id: string;
          invoice_number: string;
          status: string;
          total: number;
          paid_amount: number;
          remaining_amount: number;
        } | undefined;

        if (!invoice) {
          throw new Error(`فاتورة الشراء (${alloc.invoiceId}) غير موجودة`);
        }

        if (invoice.status !== 'POSTED') {
          throw new Error(`لا يمكن تخصيص دفعة لفاتورة شراء غير معتمدة (${invoice.invoice_number})`);
        }

        const remainingDec = new Decimal(invoice.remaining_amount);
        if (allocAmountDec.greaterThan(remainingDec)) {
          throw new Error(
            `مبلغ التخصيص ($${alloc.amount}) أكبر من الرصيد المتبقي على فاتورة الشراء ${invoice.invoice_number} ($${invoice.remaining_amount})`
          );
        }

        // Update Purchase Invoice
        const newPaid = new Decimal(invoice.paid_amount).plus(allocAmountDec).toNumber();
        const newRemaining = remainingDec.minus(allocAmountDec).toNumber();

        db.prepare(`
          UPDATE purchase_invoices
          SET paid_amount = ?,
              remaining_amount = ?
          WHERE id = ?
        `).run(newPaid, newRemaining, invoice.id);

        // Record Allocation
        db.prepare(`
          INSERT INTO payment_allocations (
            id, payment_id, invoice_type, purchase_invoice_id, allocated_amount
          ) VALUES (?, ?, 'PURCHASE', ?, ?)
        `).run(generateSecureId('palloc'), paymentId, invoice.id, alloc.amount);
      }
    }

    if (totalAllocatedDec.greaterThan(new Decimal(paymentAmount))) {
      throw new Error(`مجموع المبالغ المخصصة ($${totalAllocatedDec.toNumber()}) يتجاوز إجمالي قيمة سند الدفع ($${paymentAmount})`);
    }
  }

  // Get Payments List & Details
  static getPayments(filters?: { type?: string; partyType?: string; customerId?: string; supplierId?: string }) {
    let sql = `
      SELECT p.*,
             c.name as customer_name,
             s.name as supplier_name,
             ca.name as cash_account_name,
             u.full_name as created_by_name,
             COALESCE((SELECT SUM(allocated_amount) FROM payment_allocations WHERE payment_id = p.id), 0) as total_allocated
      FROM payments p
      LEFT JOIN customers c ON p.customer_id = c.id
      LEFT JOIN suppliers s ON p.supplier_id = s.id
      LEFT JOIN cash_accounts ca ON p.cash_account_id = ca.id
      LEFT JOIN users u ON p.created_by_id = u.id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (filters?.type) {
      sql += ' AND p.type = ?';
      params.push(filters.type);
    }
    if (filters?.partyType) {
      sql += ' AND p.party_type = ?';
      params.push(filters.partyType);
    }
    if (filters?.customerId) {
      sql += ' AND p.customer_id = ?';
      params.push(filters.customerId);
    }
    if (filters?.supplierId) {
      sql += ' AND p.supplier_id = ?';
      params.push(filters.supplierId);
    }

    sql += ' ORDER BY p.payment_date DESC, p.created_at DESC';
    return db.prepare(sql).all(...params);
  }

  static getPaymentById(id: string) {
    const payment = db.prepare(`
      SELECT p.*,
             c.name as customer_name, c.phone as customer_phone,
             s.name as supplier_name, s.phone as supplier_phone,
             ca.name as cash_account_name,
             u.full_name as created_by_name,
             COALESCE((SELECT SUM(allocated_amount) FROM payment_allocations WHERE payment_id = p.id), 0) as total_allocated
      FROM payments p
      LEFT JOIN customers c ON p.customer_id = c.id
      LEFT JOIN suppliers s ON p.supplier_id = s.id
      LEFT JOIN cash_accounts ca ON p.cash_account_id = ca.id
      LEFT JOIN users u ON p.created_by_id = u.id
      WHERE p.id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!payment) return null;

    const allocations = db.prepare(`
      SELECT pa.*,
             si.invoice_number as sales_invoice_number,
             pi.invoice_number as purchase_invoice_number
      FROM payment_allocations pa
      LEFT JOIN sales_invoices si ON pa.sales_invoice_id = si.id
      LEFT JOIN purchase_invoices pi ON pa.purchase_invoice_id = pi.id
      WHERE pa.payment_id = ?
    `).all(id);

    return {
      ...payment,
      allocations,
    };
  }

  // Customer Statement of Account (كشف حساب العميل التراكمي)
  static getCustomerStatement(customerId: string) {
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown> | undefined;
    if (!customer) {
      throw new Error('العميل غير موجود');
    }

    // Invoices (Debit: يزيد ذمة العميل)
    const invoices = db.prepare(`
      SELECT id, invoice_number as reference, invoice_date as date, 'SALES_INVOICE' as type,
             'فاتورة مبيعات' as description, total as debit, 0 as credit
      FROM sales_invoices
      WHERE customer_id = ? AND status = 'POSTED'
    `).all(customerId) as Array<{ id: string; reference: string; date: string; type: string; description: string; debit: number; credit: number }>;

    // Receipts (Credit: يخفض ذمة العميل)
    const receipts = db.prepare(`
      SELECT id, payment_number as reference, payment_date as date, 'CUSTOMER_RECEIPT' as type,
             'سند قبض نقدي/بنكي' as description, 0 as debit, amount as credit
      FROM payments
      WHERE customer_id = ? AND status = 'CONFIRMED'
    `).all(customerId) as Array<{ id: string; reference: string; date: string; type: string; description: string; debit: number; credit: number }>;

    // Merge and sort chronologically
    const allTransactions = [...invoices, ...receipts].sort((a, b) => a.date.localeCompare(b.date));

    let runningBalance = new Decimal(0);
    let totalDebit = new Decimal(0);
    let totalCredit = new Decimal(0);

    const ledger = allTransactions.map((tx) => {
      totalDebit = totalDebit.plus(new Decimal(tx.debit));
      totalCredit = totalCredit.plus(new Decimal(tx.credit));
      runningBalance = runningBalance.plus(new Decimal(tx.debit)).minus(new Decimal(tx.credit));

      return {
        ...tx,
        runningBalance: runningBalance.toNumber(),
      };
    });

    return {
      customer,
      summary: {
        totalDebit: totalDebit.toNumber(),
        totalCredit: totalCredit.toNumber(),
        outstandingBalance: runningBalance.toNumber(),
      },
      transactions: ledger,
    };
  }

  // Supplier Statement of Account (كشف حساب المورد التراكمي)
  static getSupplierStatement(supplierId: string) {
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId) as Record<string, unknown> | undefined;
    if (!supplier) {
      throw new Error('المورد غير موجود');
    }

    // Purchases (Credit: يزيد دين المورد علينا)
    const purchases = db.prepare(`
      SELECT id, invoice_number as reference, invoice_date as date, 'PURCHASE_INVOICE' as type,
             'فاتورة مشتريات' as description, 0 as debit, total as credit
      FROM purchase_invoices
      WHERE supplier_id = ? AND status = 'POSTED'
    `).all(supplierId) as Array<{ id: string; reference: string; date: string; type: string; description: string; debit: number; credit: number }>;

    // Payments (Debit: يسدد دين المورد)
    const payments = db.prepare(`
      SELECT id, payment_number as reference, payment_date as date, 'SUPPLIER_PAYMENT' as type,
             'سند صرف ودفع للمورد' as description, amount as debit, 0 as credit
      FROM payments
      WHERE supplier_id = ? AND status = 'CONFIRMED'
    `).all(supplierId) as Array<{ id: string; reference: string; date: string; type: string; description: string; debit: number; credit: number }>;

    const allTransactions = [...purchases, ...payments].sort((a, b) => a.date.localeCompare(b.date));

    let runningBalance = new Decimal(0);
    let totalDebit = new Decimal(0);
    let totalCredit = new Decimal(0);

    const ledger = allTransactions.map((tx) => {
      totalDebit = totalDebit.plus(new Decimal(tx.debit));
      totalCredit = totalCredit.plus(new Decimal(tx.credit));
      runningBalance = runningBalance.plus(new Decimal(tx.credit)).minus(new Decimal(tx.debit));

      return {
        ...tx,
        runningBalance: runningBalance.toNumber(),
      };
    });

    return {
      supplier,
      summary: {
        totalPurchases: totalCredit.toNumber(),
        totalPaid: totalDebit.toNumber(),
        outstandingPayable: runningBalance.toNumber(),
      },
      transactions: ledger,
    };
  }

  // Receivables & Payables Aging Report
  static getAgingReport() {
    const receivables = db.prepare(`
      SELECT c.id, c.name, c.phone,
             COUNT(s.id) as open_invoices_count,
             SUM(s.remaining_amount) as total_due
      FROM customers c
      JOIN sales_invoices s ON c.id = s.customer_id
      WHERE s.status = 'POSTED' AND s.remaining_amount > 0
      GROUP BY c.id
      ORDER BY total_due DESC
    `).all();

    const payables = db.prepare(`
      SELECT s.id, s.name, s.phone,
             COUNT(p.id) as open_invoices_count,
             SUM(p.remaining_amount) as total_due
      FROM suppliers s
      JOIN purchase_invoices p ON s.id = p.supplier_id
      WHERE p.status = 'POSTED' AND p.remaining_amount > 0
      GROUP BY s.id
      ORDER BY total_due DESC
    `).all();

    return {
      receivables,
      payables,
    };
  }
}
