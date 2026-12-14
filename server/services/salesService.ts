import { db } from '../db/index.ts';
import { generateSecureId } from '../lib/auth.ts';
import { InventoryService } from './inventoryService.ts';
import Decimal from 'decimal.js';

export interface CreateCustomerInput {
  name: string;
  phone: string;
  email?: string;
  address?: string;
  notes?: string;
  creditLimit?: number;
}

export interface SalesItemInput {
  variantId: string;
  quantity: number;
  unitPrice?: number; // If omitted, uses current variant salePrice
  discount?: number;
}

export interface CreateSalesInvoiceInput {
  customerId: string;
  invoiceDate: string;
  dueDate?: string;
  currency?: string;
  exchangeRate?: number;
  discount?: number;
  notes?: string;
  items: SalesItemInput[];
}

export class SalesService {
  // Customer Operations
  static getCustomers() {
    return db.prepare(`
      SELECT c.*,
             COUNT(s.id) as total_invoices,
             COALESCE(SUM(CASE WHEN s.status = 'POSTED' THEN s.remaining_amount ELSE 0 END), 0) as total_outstanding_receivables
      FROM customers c
      LEFT JOIN sales_invoices s ON c.id = s.customer_id
      GROUP BY c.id
      ORDER BY c.name ASC
    `).all();
  }

  static getCustomerById(id: string) {
    return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
  }

  static createCustomer(input: CreateCustomerInput) {
    const id = generateSecureId('cust');
    db.prepare(`
      INSERT INTO customers (id, name, phone, email, address, notes, credit_limit)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      input.name.trim(),
      input.phone.trim(),
      input.email?.trim() || null,
      input.address || null,
      input.notes || null,
      input.creditLimit || 0
    );

    return this.getCustomerById(id);
  }

  static updateCustomer(id: string, input: Partial<CreateCustomerInput>) {
    const fields: string[] = [];
    const values: unknown[] = [];

    if (input.name !== undefined) {
      fields.push('name = ?');
      values.push(input.name.trim());
    }
    if (input.phone !== undefined) {
      fields.push('phone = ?');
      values.push(input.phone.trim());
    }
    if (input.email !== undefined) {
      fields.push('email = ?');
      values.push(input.email?.trim() || null);
    }
    if (input.address !== undefined) {
      fields.push('address = ?');
      values.push(input.address || null);
    }
    if (input.notes !== undefined) {
      fields.push('notes = ?');
      values.push(input.notes || null);
    }
    if (input.creditLimit !== undefined) {
      fields.push('credit_limit = ?');
      values.push(input.creditLimit);
    }

    if (fields.length > 0) {
      fields.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE customers SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }

    return this.getCustomerById(id);
  }

  // Invoice Number Generator
  static generateInvoiceNumber(): string {
    const year = new Date().getFullYear();
    const countRow = db.prepare(`
      SELECT COUNT(*) as count FROM sales_invoices WHERE invoice_number LIKE ?
    `).get(`SAL-${year}-%`) as { count: number };

    const nextSeq = (countRow.count + 1).toString().padStart(4, '0');
    return `SAL-${year}-${nextSeq}`;
  }

  // Sales Invoices List & Details
  static getSalesInvoices(filters?: { customerId?: string; status?: string }) {
    let sql = `
      SELECT s.*, c.name as customer_name, c.phone as customer_phone,
             u.full_name as created_by_name,
             (SELECT COUNT(*) FROM sales_items WHERE sales_invoice_id = s.id) as items_count
      FROM sales_invoices s
      JOIN customers c ON s.customer_id = c.id
      LEFT JOIN users u ON s.created_by_id = u.id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (filters?.customerId) {
      sql += ' AND s.customer_id = ?';
      params.push(filters.customerId);
    }
    if (filters?.status) {
      sql += ' AND s.status = ?';
      params.push(filters.status);
    }

    sql += ' ORDER BY s.created_at DESC';
    return db.prepare(sql).all(...params);
  }

  static getSalesInvoiceById(id: string) {
    const invoice = db.prepare(`
      SELECT s.*, c.name as customer_name, c.phone as customer_phone, c.address as customer_address,
             u.full_name as created_by_name
      FROM sales_invoices s
      JOIN customers c ON s.customer_id = c.id
      LEFT JOIN users u ON s.created_by_id = u.id
      WHERE s.id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!invoice) return null;

    const items = db.prepare(`
      SELECT si.*, v.storage_capacity, v.color, v.sku, prd.name as product_name, b.name_ar as brand_name
      FROM sales_items si
      JOIN product_variants v ON si.variant_id = v.id
      JOIN products prd ON v.product_id = prd.id
      JOIN brands b ON prd.brand_id = b.id
      WHERE si.sales_invoice_id = ?
    `).all(id);

    return {
      ...invoice,
      items,
    };
  }

  // Create Draft Sales Invoice
  static createDraftInvoice(input: CreateSalesInvoiceInput, userId?: string) {
    if (!input.items || input.items.length === 0) {
      throw new Error('يجب إضافة هاتف واحد على الأقل في فاتورة المبيعات');
    }

    return db.transaction(() => {
      const invoiceId = generateSecureId('sinv');
      const invoiceNumber = this.generateInvoiceNumber();

      let subtotalDec = new Decimal(0);
      let totalCostDec = new Decimal(0);

      const calculatedItems = input.items.map((item) => {
        if (item.quantity <= 0) {
          throw new Error('الكمية المباعة يجب أن تكون أكبر من صفر');
        }

        // Fetch variant for sale price and current cost
        const variant = db.prepare(`
          SELECT v.*, p.name as product_name
          FROM product_variants v
          JOIN products p ON v.product_id = p.id
          WHERE v.id = ?
        `).get(item.variantId) as {
          id: string;
          sale_price: number;
          cost_price: number;
          current_stock: number;
          product_name: string;
        } | undefined;

        if (!variant) {
          throw new Error(`نسخة المنتج (${item.variantId}) غير موجودة`);
        }

        const unitPrice = item.unitPrice !== undefined ? item.unitPrice : variant.sale_price;
        if (unitPrice < 0) {
          throw new Error('سعر البيع لا يمكن أن يكون سالباً');
        }

        const qty = new Decimal(item.quantity);
        const price = new Decimal(unitPrice);
        const itemDiscount = new Decimal(item.discount || 0);

        const itemTotal = qty.times(price).minus(itemDiscount);
        if (itemTotal.isNegative()) {
          throw new Error('خصم البند لا يمكن أن يتجاوز إجمالي سعره');
        }

        subtotalDec = subtotalDec.plus(itemTotal);
        totalCostDec = totalCostDec.plus(qty.times(new Decimal(variant.cost_price)));

        return {
          id: generateSecureId('sitem'),
          salesInvoiceId: invoiceId,
          variantId: item.variantId,
          quantity: item.quantity,
          unitPrice,
          unitCostAtSale: variant.cost_price, // Saved historically at invoice creation/post
          discount: itemDiscount.toNumber(),
          total: itemTotal.toNumber(),
        };
      });

      const invDiscount = new Decimal(input.discount || 0);
      const totalDec = subtotalDec.minus(invDiscount);

      if (totalDec.isNegative()) {
        throw new Error('إجمالي الفاتورة لا يمكن أن يكون سالباً');
      }

      const total = totalDec.toNumber();
      const subtotal = subtotalDec.toNumber();
      const cogs = totalCostDec.toNumber();
      const profit = totalDec.minus(totalCostDec).toNumber();

      // Insert Sales Invoice Header
      db.prepare(`
        INSERT INTO sales_invoices (
          id, invoice_number, customer_id, invoice_date, due_date, status,
          currency, exchange_rate, subtotal, discount, total, cost_of_goods_sold,
          profit, paid_amount, remaining_amount, notes, created_by_id
        ) VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
      `).run(
        invoiceId,
        invoiceNumber,
        input.customerId,
        input.invoiceDate,
        input.dueDate || null,
        input.currency || 'USD',
        input.exchangeRate || 1.0,
        subtotal,
        invDiscount.toNumber(),
        total,
        cogs,
        profit,
        total, // Remaining amount initially equals total
        input.notes || null,
        userId || null
      );

      // Insert Sales Items
      const insertItem = db.prepare(`
        INSERT INTO sales_items (
          id, sales_invoice_id, variant_id, quantity, unit_price, unit_cost_at_sale, discount, total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const itm of calculatedItems) {
        insertItem.run(
          itm.id,
          itm.salesInvoiceId,
          itm.variantId,
          itm.quantity,
          itm.unitPrice,
          itm.unitCostAtSale,
          itm.discount,
          itm.total
        );
      }

      return this.getSalesInvoiceById(invoiceId);
    })();
  }

  // Post Sales Invoice (اعتماد الفاتورة التوافقي وخصم المخزون)
  static postInvoice(id: string, userId?: string) {
    return db.transaction(() => {
      // 1. Fetch invoice and verify current status
      const invoice = db.prepare('SELECT * FROM sales_invoices WHERE id = ?').get(id) as {
        id: string;
        invoice_number: string;
        customer_id: string;
        status: string;
        total: number;
        subtotal: number;
        discount: number;
      } | undefined;

      if (!invoice) {
        throw new Error('فاتورة المبيعات غير موجودة');
      }

      // 2. Strict Duplicate Posting Prevention
      if (invoice.status === 'POSTED') {
        throw new Error('فاتورة المبيعات معتمدة مسبقاً ولا يمكن تكرار اعتمادها.');
      }

      if (invoice.status === 'CANCELLED') {
        throw new Error('لا يمكن اعتماد فاتورة ملغاة.');
      }

      // 3. Fetch all items
      const items = db.prepare('SELECT * FROM sales_items WHERE sales_invoice_id = ?').all(id) as Array<{
        id: string;
        variant_id: string;
        quantity: number;
        unit_price: number;
      }>;

      if (items.length === 0) {
        throw new Error('لا يمكن اعتماد فاتورة بيع بدون بنود');
      }

      // 4. Pre-check stock availability for ALL variants first
      for (const item of items) {
        const variant = db.prepare(`
          SELECT v.current_stock, p.name as product_name, v.storage_capacity, v.color
          FROM product_variants v
          JOIN products p ON v.product_id = p.id
          WHERE v.id = ?
        `).get(item.variant_id) as {
          current_stock: number;
          product_name: string;
          storage_capacity: string;
          color: string;
        } | undefined;

        if (!variant) {
          throw new Error('نسخة المنتج غير متوفرة في النظام');
        }

        if (variant.current_stock < item.quantity) {
          throw new Error(
            `عذراً، الكمية المطلوبة للبيع (${item.quantity}) غير متوفرة لهاتف ${variant.product_name} (${variant.storage_capacity} - ${variant.color}). المتوفر في المستودع حالياً: ${variant.current_stock} فقط.`
          );
        }
      }

      // 5. Deduct stock and freeze historical cost of goods sold
      let cogsDec = new Decimal(0);
      for (const item of items) {
        const variant = db.prepare('SELECT cost_price FROM product_variants WHERE id = ?').get(item.variant_id) as { cost_price: number };
        const unitCost = variant.cost_price;

        cogsDec = cogsDec.plus(new Decimal(unitCost).times(new Decimal(item.quantity)));

        // Update sales_item historical unit cost
        db.prepare('UPDATE sales_items SET unit_cost_at_sale = ? WHERE id = ?').run(unitCost, item.id);

        // Deduct inventory with immutable movement
        InventoryService.adjustStock({
          variantId: item.variant_id,
          quantity: -item.quantity,
          type: 'SALE_OUT',
          unitCost,
          reason: `بيع بموجب فاتورة مبيعات رقم ${invoice.invoice_number}`,
          referenceType: 'SALES_INVOICE',
          referenceId: invoice.id,
          userId,
        });
      }

      // 6. Calculate finalized Profit & COGS
      const cogs = cogsDec.toNumber();
      const profit = new Decimal(invoice.total).minus(cogsDec).toNumber();

      // 7. Update Sales Invoice to POSTED
      db.prepare(`
        UPDATE sales_invoices
        SET status = 'POSTED',
            cost_of_goods_sold = ?,
            profit = ?,
            posted_at = datetime('now')
        WHERE id = ?
      `).run(cogs, profit, id);

      // 8. Record Audit Log
      db.prepare(`
        INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details)
        VALUES (?, ?, 'SALES_INVOICE_POSTED', 'SALES_INVOICE', ?, ?)
      `).run(
        generateSecureId('aud'),
        userId || null,
        id,
        JSON.stringify({
          invoiceNumber: invoice.invoice_number,
          total: invoice.total,
          cogs,
          profit,
        })
      );

      return this.getSalesInvoiceById(id);
    })();
  }

  // Cancel Sales Invoice
  static cancelInvoice(id: string, reason: string, userId?: string) {
    return db.transaction(() => {
      const invoice = db.prepare('SELECT * FROM sales_invoices WHERE id = ?').get(id) as {
        id: string;
        invoice_number: string;
        status: string;
        paid_amount: number;
      } | undefined;

      if (!invoice) {
        throw new Error('فاتورة المبيعات غير موجودة');
      }

      if (invoice.status === 'CANCELLED') {
        throw new Error('الفاتورة ملغاة بالفعل');
      }

      if (invoice.paid_amount > 0) {
        throw new Error('لا يمكن إلغاء فاتورة تم استلام دفعات مالية مسجلة عليها. يرجى إلغاء أو رد الدفعات أولاً.');
      }

      // If it was POSTED, return stock back to warehouse
      if (invoice.status === 'POSTED') {
        const items = db.prepare('SELECT * FROM sales_items WHERE sales_invoice_id = ?').all(id) as Array<{
          variant_id: string;
          quantity: number;
          unit_cost_at_sale: number;
        }>;

        for (const item of items) {
          InventoryService.adjustStock({
            variantId: item.variant_id,
            quantity: item.quantity, // Return back
            type: 'RETURN_IN',
            unitCost: item.unit_cost_at_sale,
            reason: `إرجاع مخزون لإلغاء فاتورة البيع رقم ${invoice.invoice_number}: ${reason}`,
            referenceType: 'SALES_INVOICE_CANCEL',
            referenceId: invoice.id,
            userId,
          });
        }
      }

      db.prepare(`
        UPDATE sales_invoices
        SET status = 'CANCELLED',
            remaining_amount = 0
        WHERE id = ?
      `).run(id);

      db.prepare(`
        INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details)
        VALUES (?, ?, 'SALES_INVOICE_CANCELLED', 'SALES_INVOICE', ?, ?)
      `).run(
        generateSecureId('aud'),
        userId || null,
        id,
        JSON.stringify({ reason })
      );

      return this.getSalesInvoiceById(id);
    })();
  }
}
