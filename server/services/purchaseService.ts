import { db } from '../db/index.ts';
import { generateSecureId } from '../lib/auth.ts';
import { InventoryService } from './inventoryService.ts';
import Decimal from 'decimal.js';

export interface CreateSupplierInput {
  name: string;
  phone: string;
  email?: string;
  address?: string;
  notes?: string;
}

export interface PurchaseItemInput {
  variantId: string;
  quantity: number;
  unitCost: number;
  discount?: number;
}

export interface CreatePurchaseInvoiceInput {
  supplierId: string;
  invoiceDate: string;
  dueDate?: string;
  currency?: string;
  exchangeRate?: number;
  discount?: number;
  extraCosts?: number;
  notes?: string;
  items: PurchaseItemInput[];
}

export class PurchaseService {
  // Supplier Operations
  static getSuppliers() {
    return db.prepare(`
      SELECT s.*,
             COUNT(p.id) as total_invoices,
             COALESCE(SUM(CASE WHEN p.status = 'POSTED' THEN p.remaining_amount ELSE 0 END), 0) as total_outstanding_debt
      FROM suppliers s
      LEFT JOIN purchase_invoices p ON s.id = p.supplier_id
      GROUP BY s.id
      ORDER BY s.name ASC
    `).all();
  }

  static getSupplierById(id: string) {
    return db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
  }

  static createSupplier(input: CreateSupplierInput) {
    const id = generateSecureId('supp');
    db.prepare(`
      INSERT INTO suppliers (id, name, phone, email, address, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, input.name.trim(), input.phone.trim(), input.email?.trim() || null, input.address || null, input.notes || null);

    return this.getSupplierById(id);
  }

  static updateSupplier(id: string, input: Partial<CreateSupplierInput>) {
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

    if (fields.length > 0) {
      fields.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE suppliers SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }

    return this.getSupplierById(id);
  }

  // Invoice Number Generator
  static generateInvoiceNumber(): string {
    const year = new Date().getFullYear();
    const countRow = db.prepare(`
      SELECT COUNT(*) as count FROM purchase_invoices WHERE invoice_number LIKE ?
    `).get(`PUR-${year}-%`) as { count: number };

    const nextSeq = (countRow.count + 1).toString().padStart(4, '0');
    return `PUR-${year}-${nextSeq}`;
  }

  // Purchase Invoices List & Details
  static getPurchaseInvoices(filters?: { supplierId?: string; status?: string }) {
    let sql = `
      SELECT p.*, s.name as supplier_name, s.phone as supplier_phone,
             u.full_name as created_by_name,
             (SELECT COUNT(*) FROM purchase_items WHERE purchase_invoice_id = p.id) as items_count
      FROM purchase_invoices p
      JOIN suppliers s ON p.supplier_id = s.id
      LEFT JOIN users u ON p.created_by_id = u.id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (filters?.supplierId) {
      sql += ' AND p.supplier_id = ?';
      params.push(filters.supplierId);
    }
    if (filters?.status) {
      sql += ' AND p.status = ?';
      params.push(filters.status);
    }

    sql += ' ORDER BY p.created_at DESC';
    return db.prepare(sql).all(...params);
  }

  static getPurchaseInvoiceById(id: string) {
    const invoice = db.prepare(`
      SELECT p.*, s.name as supplier_name, s.phone as supplier_phone, s.address as supplier_address,
             u.full_name as created_by_name
      FROM purchase_invoices p
      JOIN suppliers s ON p.supplier_id = s.id
      LEFT JOIN users u ON p.created_by_id = u.id
      WHERE p.id = ?
    `).get(id) as Record<string, unknown> | undefined;

    if (!invoice) return null;

    const items = db.prepare(`
      SELECT pi.*, v.storage_capacity, v.color, v.sku, prd.name as product_name, b.name_ar as brand_name
      FROM purchase_items pi
      JOIN product_variants v ON pi.variant_id = v.id
      JOIN products prd ON v.product_id = prd.id
      JOIN brands b ON prd.brand_id = b.id
      WHERE pi.purchase_invoice_id = ?
    `).all(id);

    return {
      ...invoice,
      items,
    };
  }

  // Create Draft Purchase Invoice
  static createDraftInvoice(input: CreatePurchaseInvoiceInput, userId?: string) {
    if (!input.items || input.items.length === 0) {
      throw new Error('يجب إضافة بند واحد على الأقل في فاتورة الشراء');
    }

    return db.transaction(() => {
      const invoiceId = generateSecureId('pinv');
      const invoiceNumber = this.generateInvoiceNumber();

      // Precise financial calculations using Decimal.js
      let subtotalDec = new Decimal(0);
      const calculatedItems = input.items.map((item) => {
        if (item.quantity <= 0) {
          throw new Error('الكمية يجب أن تكون أكبر من صفر');
        }
        if (item.unitCost < 0) {
          throw new Error('تكلفة الوحدة لا يمكن أن تكون سالبة');
        }

        const qty = new Decimal(item.quantity);
        const cost = new Decimal(item.unitCost);
        const itemDiscount = new Decimal(item.discount || 0);

        const itemTotal = qty.times(cost).minus(itemDiscount);
        if (itemTotal.isNegative()) {
          throw new Error('خصم البند لا يمكن أن يتجاوز إجمالي قيمته');
        }

        subtotalDec = subtotalDec.plus(itemTotal);

        return {
          id: generateSecureId('pitem'),
          purchaseInvoiceId: invoiceId,
          variantId: item.variantId,
          quantity: item.quantity,
          unitCost: item.unitCost,
          discount: itemDiscount.toNumber(),
          totalCost: itemTotal.toNumber(),
        };
      });

      const invDiscount = new Decimal(input.discount || 0);
      const invExtra = new Decimal(input.extraCosts || 0);
      const totalDec = subtotalDec.minus(invDiscount).plus(invExtra);

      if (totalDec.isNegative()) {
        throw new Error('إجمالي الفاتورة لا يمكن أن يكون سالباً');
      }

      const total = totalDec.toNumber();
      const subtotal = subtotalDec.toNumber();

      // Insert Purchase Invoice Header
      db.prepare(`
        INSERT INTO purchase_invoices (
          id, invoice_number, supplier_id, invoice_date, due_date, status,
          currency, exchange_rate, subtotal, discount, extra_costs, total,
          paid_amount, remaining_amount, notes, created_by_id
        ) VALUES (?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
      `).run(
        invoiceId,
        invoiceNumber,
        input.supplierId,
        input.invoiceDate,
        input.dueDate || null,
        input.currency || 'USD',
        input.exchangeRate || 1.0,
        subtotal,
        invDiscount.toNumber(),
        invExtra.toNumber(),
        total,
        total, // Initially remaining equals total
        input.notes || null,
        userId || null
      );

      // Insert Purchase Items
      const insertItem = db.prepare(`
        INSERT INTO purchase_items (
          id, purchase_invoice_id, variant_id, quantity, unit_cost, discount, total_cost
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      for (const itm of calculatedItems) {
        insertItem.run(
          itm.id,
          itm.purchaseInvoiceId,
          itm.variantId,
          itm.quantity,
          itm.unitCost,
          itm.discount,
          itm.totalCost
        );
      }

      return this.getPurchaseInvoiceById(invoiceId);
    })();
  }

  // Post Invoice (اعتماد الفاتورة في Transaction واحدة)
  static postInvoice(id: string, userId?: string) {
    return db.transaction(() => {
      // 1. Fetch invoice and verify current status
      const invoice = db.prepare('SELECT * FROM purchase_invoices WHERE id = ?').get(id) as {
        id: string;
        invoice_number: string;
        supplier_id: string;
        status: string;
        total: number;
      } | undefined;

      if (!invoice) {
        throw new Error('فاتورة الشراء غير موجودة');
      }

      // 2. Strict Duplicate Posting Prevention
      if (invoice.status === 'POSTED') {
        throw new Error('الفاتورة معتمدة مسبقاً ولا يمكن إعادة اعتمادها لتجنب مضاعفة المخزون والذمم.');
      }

      if (invoice.status === 'CANCELLED') {
        throw new Error('لا يمكن اعتماد فاتورة ملغاة.');
      }

      // 3. Fetch all items
      const items = db.prepare('SELECT * FROM purchase_items WHERE purchase_invoice_id = ?').all(id) as Array<{
        variant_id: string;
        quantity: number;
        unit_cost: number;
      }>;

      if (items.length === 0) {
        throw new Error('لا يمكن اعتماد فاتورة شراء خالية من البنود');
      }

      // 4. Update warehouse stock and moving weighted cost for each item
      for (const item of items) {
        InventoryService.adjustStock({
          variantId: item.variant_id,
          quantity: item.quantity,
          type: 'PURCHASE_IN',
          unitCost: item.unit_cost,
          reason: `توريد شراء فاتورة رقم ${invoice.invoice_number}`,
          referenceType: 'PURCHASE_INVOICE',
          referenceId: invoice.id,
          userId,
        });
      }

      // 5. Update invoice status to POSTED
      db.prepare(`
        UPDATE purchase_invoices
        SET status = 'POSTED',
            posted_at = datetime('now')
        WHERE id = ?
      `).run(id);

      // 6. Record Audit Log
      db.prepare(`
        INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details)
        VALUES (?, ?, 'PURCHASE_INVOICE_POSTED', 'PURCHASE_INVOICE', ?, ?)
      `).run(
        generateSecureId('aud'),
        userId || null,
        id,
        JSON.stringify({
          invoiceNumber: invoice.invoice_number,
          total: invoice.total,
          itemsCount: items.length,
        })
      );

      return this.getPurchaseInvoiceById(id);
    })();
  }

  // Cancel Invoice
  static cancelInvoice(id: string, reason: string, userId?: string) {
    return db.transaction(() => {
      const invoice = db.prepare('SELECT * FROM purchase_invoices WHERE id = ?').get(id) as {
        id: string;
        invoice_number: string;
        status: string;
        paid_amount: number;
      } | undefined;

      if (!invoice) {
        throw new Error('الفاتورة غير موجودة');
      }

      if (invoice.status === 'CANCELLED') {
        throw new Error('الفاتورة ملغاة بالفعل');
      }

      if (invoice.paid_amount > 0) {
        throw new Error('لا يمكن إلغاء فاتورة تم سداد دفعات مالية مرتبطة بها. يجب إلغاء أو رد الدفعات أولاً.');
      }

      // If it was POSTED, reverse the stock movements
      if (invoice.status === 'POSTED') {
        const items = db.prepare('SELECT * FROM purchase_items WHERE purchase_invoice_id = ?').all(id) as Array<{
          variant_id: string;
          quantity: number;
          unit_cost: number;
        }>;

        for (const item of items) {
          InventoryService.adjustStock({
            variantId: item.variant_id,
            quantity: -item.quantity, // Deduct back
            type: 'ADJUSTMENT_OUT',
            unitCost: item.unit_cost,
            reason: `عكس مخزون لإلغاء فاتورة الشراء رقم ${invoice.invoice_number}: ${reason}`,
            referenceType: 'PURCHASE_INVOICE_CANCEL',
            referenceId: invoice.id,
            userId,
          });
        }
      }

      db.prepare(`
        UPDATE purchase_invoices
        SET status = 'CANCELLED',
            remaining_amount = 0
        WHERE id = ?
      `).run(id);

      db.prepare(`
        INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details)
        VALUES (?, ?, 'PURCHASE_INVOICE_CANCELLED', 'PURCHASE_INVOICE', ?, ?)
      `).run(
        generateSecureId('aud'),
        userId || null,
        id,
        JSON.stringify({ reason })
      );

      return this.getPurchaseInvoiceById(id);
    })();
  }
}
