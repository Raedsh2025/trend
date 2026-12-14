import { db } from '../db/index.ts';
import Decimal from 'decimal.js';

export interface DateFilter {
  startDate?: string;
  endDate?: string;
}

export class ReportService {
  // 1. Executive Dashboard KPIs
  static getDashboardKPIs(filter?: DateFilter) {
    let dateSalesClause = '';
    let datePurchasesClause = '';
    let dateExpensesClause = '';
    const salesParams: unknown[] = [];
    const purchaseParams: unknown[] = [];
    const expenseParams: unknown[] = [];

    if (filter?.startDate) {
      dateSalesClause += ' AND invoice_date >= ?';
      salesParams.push(filter.startDate);

      datePurchasesClause += ' AND invoice_date >= ?';
      purchaseParams.push(filter.startDate);

      dateExpensesClause += ' AND expense_date >= ?';
      expenseParams.push(filter.startDate);
    }

    if (filter?.endDate) {
      dateSalesClause += ' AND invoice_date <= ?';
      salesParams.push(filter.endDate);

      datePurchasesClause += ' AND invoice_date <= ?';
      purchaseParams.push(filter.endDate);

      dateExpensesClause += ' AND expense_date <= ?';
      expenseParams.push(filter.endDate);
    }

    // Sales Aggregation
    const salesRow = db.prepare(`
      SELECT
        COALESCE(SUM(total), 0) as total_sales,
        COALESCE(SUM(cost_of_goods_sold), 0) as total_cogs,
        COALESCE(SUM(profit), 0) as total_gross_profit,
        COALESCE(SUM(paid_amount), 0) as total_collected,
        COALESCE(SUM(remaining_amount), 0) as total_open_receivables,
        COUNT(id) as invoices_count
      FROM sales_invoices
      WHERE status = 'POSTED' ${dateSalesClause}
    `).get(...salesParams) as {
      total_sales: number;
      total_cogs: number;
      total_gross_profit: number;
      total_collected: number;
      total_open_receivables: number;
      invoices_count: number;
    };

    // Purchases Aggregation
    const purchaseRow = db.prepare(`
      SELECT
        COALESCE(SUM(total), 0) as total_purchases,
        COALESCE(SUM(paid_amount), 0) as total_paid,
        COALESCE(SUM(remaining_amount), 0) as total_open_payables,
        COUNT(id) as invoices_count
      FROM purchase_invoices
      WHERE status = 'POSTED' ${datePurchasesClause}
    `).get(...purchaseParams) as {
      total_purchases: number;
      total_paid: number;
      total_open_payables: number;
      invoices_count: number;
    };

    // Expenses Aggregation (in base currency USD)
    const expenseRow = db.prepare(`
      SELECT
        COALESCE(SUM(amount_in_base_currency), 0) as total_expenses,
        COUNT(id) as count
      FROM expenses
      WHERE 1=1 ${dateExpensesClause}
    `).get(...expenseParams) as {
      total_expenses: number;
      count: number;
    };

    // Current Warehouse Inventory Valuation (Real-time snapshot)
    const inventoryRow = db.prepare(`
      SELECT
        COALESCE(SUM(current_stock), 0) as total_units,
        COALESCE(SUM(current_stock * cost_price), 0) as total_valuation,
        COALESCE(SUM(current_stock * sale_price), 0) as expected_revenue,
        COUNT(id) as active_variants_count
      FROM product_variants
      WHERE current_stock > 0
    `).get() as {
      total_units: number;
      total_valuation: number;
      expected_revenue: number;
      active_variants_count: number;
    };

    // Cash Accounts Snapshot
    const cashAccounts = db.prepare('SELECT id, name, currency, balance FROM cash_accounts').all() as Array<{
      id: string;
      name: string;
      currency: string;
      balance: number;
    }>;

    // Low stock variants count
    const lowStockCount = (db.prepare('SELECT COUNT(*) as count FROM product_variants WHERE current_stock <= alert_threshold').get() as { count: number }).count;

    // Financial Calculation: Net Operating Profit
    const grossProfitDec = new Decimal(salesRow.total_gross_profit);
    const expensesDec = new Decimal(expenseRow.total_expenses);
    const netProfit = grossProfitDec.minus(expensesDec).toDecimalPlaces(2).toNumber();

    return {
      sales: {
        totalRevenue: new Decimal(salesRow.total_sales).toDecimalPlaces(2).toNumber(),
        totalCOGS: new Decimal(salesRow.total_cogs).toDecimalPlaces(2).toNumber(),
        grossProfit: new Decimal(salesRow.total_gross_profit).toDecimalPlaces(2).toNumber(),
        invoicesCount: salesRow.invoices_count,
        totalCollected: new Decimal(salesRow.total_collected).toDecimalPlaces(2).toNumber(),
        outstandingReceivables: new Decimal(salesRow.total_open_receivables).toDecimalPlaces(2).toNumber(),
      },
      purchases: {
        totalPurchases: new Decimal(purchaseRow.total_purchases).toDecimalPlaces(2).toNumber(),
        totalPaid: new Decimal(purchaseRow.total_paid).toDecimalPlaces(2).toNumber(),
        outstandingPayables: new Decimal(purchaseRow.total_open_payables).toDecimalPlaces(2).toNumber(),
        invoicesCount: purchaseRow.invoices_count,
      },
      expenses: {
        totalOperatingExpenses: new Decimal(expenseRow.total_expenses).toDecimalPlaces(2).toNumber(),
        expensesCount: expenseRow.count,
      },
      profits: {
        grossProfit: new Decimal(salesRow.total_gross_profit).toDecimalPlaces(2).toNumber(),
        netOperatingProfit: netProfit,
        profitMarginPercent: salesRow.total_sales > 0
          ? new Decimal(netProfit).dividedBy(new Decimal(salesRow.total_sales)).times(100).toDecimalPlaces(2).toNumber()
          : 0,
      },
      inventory: {
        totalPhonesInStock: inventoryRow.total_units,
        totalInventoryCostValuation: inventoryRow.total_valuation,
        expectedRetailRevenue: inventoryRow.expected_revenue,
        lowStockAlertsCount: lowStockCount,
      },
      cashBalances: cashAccounts,
    };
  }

  // 2. Sales Report by Product
  static getSalesReport(filter?: DateFilter & { brandId?: string }) {
    let sql = `
      SELECT
        p.id as product_id,
        p.name as product_name,
        b.name_ar as brand_name,
        v.storage_capacity,
        v.color,
        v.sku,
        SUM(si.quantity) as units_sold,
        SUM(si.total) as total_revenue,
        SUM(si.quantity * si.unit_cost_at_sale) as total_cogs,
        SUM(si.total - (si.quantity * si.unit_cost_at_sale)) as gross_profit
      FROM sales_items si
      JOIN sales_invoices s ON si.sales_invoice_id = s.id
      JOIN product_variants v ON si.variant_id = v.id
      JOIN products p ON v.product_id = p.id
      JOIN brands b ON p.brand_id = b.id
      WHERE s.status = 'POSTED'
    `;
    const params: unknown[] = [];

    if (filter?.startDate) {
      sql += ' AND s.invoice_date >= ?';
      params.push(filter.startDate);
    }
    if (filter?.endDate) {
      sql += ' AND s.invoice_date <= ?';
      params.push(filter.endDate);
    }
    if (filter?.brandId) {
      sql += ' AND p.brand_id = ?';
      params.push(filter.brandId);
    }

    sql += ' GROUP BY v.id ORDER BY total_revenue DESC';
    return db.prepare(sql).all(...params);
  }

  // 3. Purchases Report by Supplier
  static getPurchasesReport(filter?: DateFilter) {
    let sql = `
      SELECT
        s.id as supplier_id,
        s.name as supplier_name,
        s.phone as supplier_phone,
        COUNT(p.id) as invoices_count,
        SUM(p.total) as total_purchased,
        SUM(p.paid_amount) as total_paid,
        SUM(p.remaining_amount) as outstanding_debt
      FROM purchase_invoices p
      JOIN suppliers s ON p.supplier_id = s.id
      WHERE p.status = 'POSTED'
    `;
    const params: unknown[] = [];

    if (filter?.startDate) {
      sql += ' AND p.invoice_date >= ?';
      params.push(filter.startDate);
    }
    if (filter?.endDate) {
      sql += ' AND p.invoice_date <= ?';
      params.push(filter.endDate);
    }

    sql += ' GROUP BY s.id ORDER BY total_purchased DESC';
    return db.prepare(sql).all(...params);
  }

  // 4. Profit & Loss Statement (P&L)
  static getProfitLossStatement(filter?: DateFilter) {
    const kpis = this.getDashboardKPIs(filter);

    let expenseSql = `
      SELECT c.name_ar as category_name, SUM(e.amount_in_base_currency) as total_amount, COUNT(e.id) as count
      FROM expenses e
      JOIN expense_categories c ON e.category_id = c.id
      WHERE 1=1
    `;
    const expParams: unknown[] = [];
    if (filter?.startDate) {
      expenseSql += ' AND e.expense_date >= ?';
      expParams.push(filter.startDate);
    }
    if (filter?.endDate) {
      expenseSql += ' AND e.expense_date <= ?';
      expParams.push(filter.endDate);
    }
    expenseSql += ' GROUP BY c.id ORDER BY total_amount DESC';

    const expensesByCategory = db.prepare(expenseSql).all(...expParams);

    return {
      revenue: kpis.sales.totalRevenue,
      cogs: kpis.sales.totalCOGS,
      grossProfit: kpis.profits.grossProfit,
      operatingExpenses: {
        total: kpis.expenses.totalOperatingExpenses,
        categories: expensesByCategory,
      },
      netOperatingProfit: kpis.profits.netOperatingProfit,
      marginPercent: kpis.profits.profitMarginPercent,
    };
  }

  // 5. CSV Export Generator (UTF-8 with BOM for Excel Arabic compatibility)
  static generateCSV(type: 'sales' | 'purchases' | 'inventory' | 'expenses'): string {
    const BOM = '\uFEFF';

    if (type === 'sales') {
      const rows = db.prepare(`
        SELECT s.invoice_number, c.name as customer_name, s.invoice_date, s.currency,
               s.total, s.cost_of_goods_sold, s.profit, s.paid_amount, s.remaining_amount
        FROM sales_invoices s
        JOIN customers c ON s.customer_id = c.id
        WHERE s.status = 'POSTED'
        ORDER BY s.invoice_date DESC
      `).all() as Array<Record<string, unknown>>;

      const header = 'رقم الفاتورة,العميل,التاريخ,العملة,الإجمالي,تكلفة البضاعة,الربح الصافي,المدفوع,المتبقي\n';
      const lines = rows.map(r => `"${r.invoice_number}","${r.customer_name}","${r.invoice_date}","${r.currency}",${r.total},${r.cost_of_goods_sold},${r.profit},${r.paid_amount},${r.remaining_amount}`).join('\n');
      return BOM + header + lines;
    }

    if (type === 'purchases') {
      const rows = db.prepare(`
        SELECT p.invoice_number, s.name as supplier_name, p.invoice_date, p.currency,
               p.total, p.paid_amount, p.remaining_amount
        FROM purchase_invoices p
        JOIN suppliers s ON p.supplier_id = s.id
        WHERE p.status = 'POSTED'
        ORDER BY p.invoice_date DESC
      `).all() as Array<Record<string, unknown>>;

      const header = 'رقم الفاتورة,المورد,التاريخ,العملة,الإجمالي,المدفوع,المتبقي للشركة\n';
      const lines = rows.map(r => `"${r.invoice_number}","${r.supplier_name}","${r.invoice_date}","${r.currency}",${r.total},${r.paid_amount},${r.remaining_amount}`).join('\n');
      return BOM + header + lines;
    }

    if (type === 'inventory') {
      const rows = db.prepare(`
        SELECT p.name as product_name, b.name_ar as brand, v.storage_capacity, v.color, v.sku,
               v.cost_price, v.sale_price, v.current_stock, (v.current_stock * v.cost_price) as valuation
        FROM product_variants v
        JOIN products p ON v.product_id = p.id
        JOIN brands b ON p.brand_id = b.id
        ORDER BY b.name_ar ASC, p.name ASC
      `).all() as Array<Record<string, unknown>>;

      const header = 'الهاتف,الماركة,السعة,اللون,SKU,سعر التكلفة,سعر البيع بالجملة,الكمية المتوفرة,إجمالي القيمة\n';
      const lines = rows.map(r => `"${r.product_name}","${r.brand}","${r.storage_capacity}","${r.color}","${r.sku}",${r.cost_price},${r.sale_price},${r.current_stock},${r.valuation}`).join('\n');
      return BOM + header + lines;
    }

    // Default expenses
    const rows = db.prepare(`
      SELECT e.expense_date, c.name_ar as category, e.description, e.amount, e.currency, e.amount_in_base_currency
      FROM expenses e
      JOIN expense_categories c ON e.category_id = c.id
      ORDER BY e.expense_date DESC
    `).all() as Array<Record<string, unknown>>;

    const header = 'التاريخ,التصنيف,الوصف والبيان,المبلغ الأصلي,العملة,المعادل بالدولار\n';
    const lines = rows.map(r => `"${r.expense_date}","${r.category}","${r.description}",${r.amount},"${r.currency}",${r.amount_in_base_currency}`).join('\n');
    return BOM + header + lines;
  }
}
