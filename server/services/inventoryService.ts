import { db } from '../db/index.ts';
import { generateSecureId } from '../lib/auth.ts';

export interface CreateBrandInput {
  name: string;
  nameAr: string;
  logoUrl?: string;
}

export interface CreateProductInput {
  brandId: string;
  name: string;
  model: string;
  description?: string;
  specifications?: Record<string, string>;
  imageUrl?: string;
  isPublished?: boolean;
  variants?: Array<{
    storageCapacity: string;
    color: string;
    sku: string;
    salePrice: number;
    costPrice?: number;
    initialStock?: number;
    alertThreshold?: number;
  }>;
}

export interface AdjustStockInput {
  variantId: string;
  quantity: number; // positive for addition, negative for deduction
  type: 'PURCHASE_IN' | 'SALE_OUT' | 'ADJUSTMENT_IN' | 'ADJUSTMENT_OUT' | 'RETURN_IN';
  unitCost: number;
  reason: string;
  referenceType?: string;
  referenceId?: string;
  userId?: string;
}

export class InventoryService {
  // Brand Operations
  static getBrands() {
    return db.prepare(`
      SELECT b.*, (SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id) AS product_count
      FROM brands b
      ORDER BY b.name ASC
    `).all();
  }

  static createBrand(input: CreateBrandInput) {
    const id = generateSecureId('brd');
    db.prepare(`
      INSERT INTO brands (id, name, name_ar, logo_url, is_active)
      VALUES (?, ?, ?, ?, 1)
    `).run(id, input.name.trim(), input.nameAr.trim(), input.logoUrl || null);

    return db.prepare('SELECT * FROM brands WHERE id = ?').get(id);
  }

  static deleteBrand(id: string) {
    const brand = db.prepare('SELECT id, name_ar FROM brands WHERE id = ?').get(id) as { id: string; name_ar: string } | undefined;
    if (!brand) throw new Error('العلامة التجارية غير موجودة');

    const linkedProducts = db.prepare('SELECT COUNT(*) AS count FROM products WHERE brand_id = ?').get(id) as { count: number };
    if (linkedProducts.count > 0) {
      throw new Error(`لا يمكن حذف العلامة التجارية لأنها مرتبطة بـ ${linkedProducts.count} هاتف. انقل الهواتف إلى علامة أخرى أولاً.`);
    }

    db.prepare('DELETE FROM brands WHERE id = ?').run(id);
    return { id, deleted: true };
  }

  // Product Operations
  static getProducts(filters?: { brandId?: string; search?: string; isPublished?: boolean; includeArchived?: boolean }) {
    let sql = `
      SELECT p.*, b.name as brand_name, b.name_ar as brand_name_ar,
             COUNT(v.id) as variants_count,
             COALESCE(SUM(v.current_stock), 0) as total_stock,
             MIN(v.sale_price) as min_price,
             MAX(v.sale_price) as max_price
      FROM products p
      JOIN brands b ON p.brand_id = b.id
      LEFT JOIN product_variants v ON p.id = v.product_id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (!filters?.includeArchived) sql += ' AND p.is_archived = 0';

    if (filters?.brandId) {
      sql += ' AND p.brand_id = ?';
      params.push(filters.brandId);
    }

    if (filters?.search) {
      sql += ' AND (p.name LIKE ? OR p.model LIKE ? OR p.description LIKE ?)';
      const term = `%${filters.search}%`;
      params.push(term, term, term);
    }

    if (filters?.isPublished !== undefined) {
      sql += ' AND p.is_published = ?';
      params.push(filters.isPublished ? 1 : 0);
    }

    sql += ' GROUP BY p.id ORDER BY p.created_at DESC';

    const products = db.prepare(sql).all(...params);

    // Attach variants and images
    return products.map((prod: unknown) => {
      const p = prod as { id: string; specifications: string | null };
      const variants = db.prepare('SELECT * FROM product_variants WHERE product_id = ? ORDER BY sale_price ASC').all(p.id);
      const images = db.prepare('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC').all(p.id);
      return {
        ...p,
        specifications: p.specifications ? JSON.parse(p.specifications) : {},
        variants,
        images,
      };
    });
  }

  static setProductArchived(id: string, archived: boolean) {
    const product = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
    if (!product) throw new Error('الهاتف غير موجود');

    db.prepare(`
      UPDATE products
      SET is_archived = ?, is_published = CASE WHEN ? = 1 THEN 0 ELSE is_published END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(archived ? 1 : 0, archived ? 1 : 0, id);

    return { id, is_archived: archived ? 1 : 0 };
  }

  static getProductById(id: string) {
    const product = db.prepare(`
      SELECT p.*, b.name as brand_name, b.name_ar as brand_name_ar
      FROM products p
      JOIN brands b ON p.brand_id = b.id
      WHERE p.id = ?
    `).get(id) as { id: string; specifications: string | null } | undefined;

    if (!product) return null;

    const variants = db.prepare('SELECT * FROM product_variants WHERE product_id = ? ORDER BY sale_price ASC').all(id);
    const images = db.prepare('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order ASC').all(id);

    return {
      ...product,
      specifications: product.specifications ? JSON.parse(product.specifications) : {},
      variants,
      images,
    };
  }

  static createProduct(input: CreateProductInput, userId?: string) {
    return db.transaction(() => {
      const productId = generateSecureId('prd');

      db.prepare(`
        INSERT INTO products (id, brand_id, name, model, description, specifications, is_published)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        productId,
        input.brandId,
        input.name.trim(),
        input.model.trim(),
        input.description || null,
        input.specifications ? JSON.stringify(input.specifications) : null,
        input.isPublished !== false ? 1 : 0
      );

      if (input.imageUrl) {
        db.prepare('INSERT INTO product_images (id, product_id, url, is_primary, sort_order, alt_text) VALUES (?, ?, ?, 1, 0, ?)')
          .run(generateSecureId('img'), productId, input.imageUrl.trim(), input.name.trim());
      }

      // Create variants if supplied
      if (input.variants && input.variants.length > 0) {
        for (const v of input.variants) {
          const variantId = generateSecureId('var');
          const initialStock = v.initialStock || 0;
          const costPrice = v.costPrice || 0;

          db.prepare(`
            INSERT INTO product_variants (
              id, product_id, storage_capacity, color, sku, sale_price, cost_price, current_stock, alert_threshold, is_available
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
          `).run(
            variantId,
            productId,
            v.storageCapacity.trim(),
            v.color.trim(),
            v.sku.trim().toUpperCase(),
            v.salePrice,
            costPrice,
            initialStock,
            v.alertThreshold ?? 3
          );

          if (initialStock > 0) {
            db.prepare(`
              INSERT INTO stock_movements (
                id, variant_id, type, quantity, unit_cost, reason, reference_type, reference_id, user_id
              ) VALUES (?, ?, 'ADJUSTMENT_IN', ?, ?, 'رصيد افتتاحي عند إضافة المنتج', 'INITIAL_STOCK', ?, ?)
            `).run(
              generateSecureId('mov'),
              variantId,
              initialStock,
              costPrice,
              productId,
              userId || null
            );
          }
        }
      }

      return this.getProductById(productId);
    })();
  }

  static updateProduct(id: string, updates: Partial<CreateProductInput>) {
    const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
    if (!existing) {
      throw new Error('المنتج المطلوب غير موجود');
    }

    const fields: string[] = [];
    const values: unknown[] = [];

    if (updates.name !== undefined) {
      fields.push('name = ?');
      values.push(updates.name.trim());
    }
    if (updates.model !== undefined) {
      fields.push('model = ?');
      values.push(updates.model.trim());
    }
    if (updates.description !== undefined) {
      fields.push('description = ?');
      values.push(updates.description);
    }
    if (updates.specifications !== undefined) {
      fields.push('specifications = ?');
      values.push(JSON.stringify(updates.specifications));
    }
    if (updates.imageUrl !== undefined) {
      db.prepare('DELETE FROM product_images WHERE product_id = ?').run(id);
      if (updates.imageUrl.trim()) {
        db.prepare('INSERT INTO product_images (id, product_id, url, is_primary, sort_order, alt_text) VALUES (?, ?, ?, 1, 0, ?)')
          .run(generateSecureId('img'), id, updates.imageUrl.trim(), 'Product image');
      }
    }
    if (updates.isPublished !== undefined) {
      fields.push('is_published = ?');
      values.push(updates.isPublished ? 1 : 0);
    }

    if (fields.length > 0) {
      fields.push("updated_at = datetime('now')");
      values.push(id);
      db.prepare(`UPDATE products SET ${fields.join(', ')} WHERE id = ?`).run(...values);
    }

    return this.getProductById(id);
  }

  // Stock Movements & Atomic Inventory Execution
  static adjustStock(input: AdjustStockInput) {
    return db.transaction(() => {
      // 1. Fetch variant and lock check
      const variant = db.prepare(`
        SELECT v.*, p.name as product_name
        FROM product_variants v
        JOIN products p ON v.product_id = p.id
        WHERE v.id = ?
      `).get(input.variantId) as {
        id: string;
        product_id: string;
        product_name: string;
        current_stock: number;
        cost_price: number;
        sale_price: number;
      } | undefined;

      if (!variant) {
        throw new Error('نسخة المنتج المطلوبة غير موجودة');
      }

      const newStock = variant.current_stock + input.quantity;

      // 2. Strict Negative Stock Prevention
      if (newStock < 0) {
        throw new Error(
          `لا يمكن إتمام العملية: الكمية المتوفرة في المستودع (${variant.current_stock}) أقل من الكمية المطلوبة للخروج (${Math.abs(input.quantity)}).`
        );
      }

      // 3. Update Moving Weighted Average Cost if incoming purchase
      let updatedCostPrice = variant.cost_price;
      if (input.type === 'PURCHASE_IN' && input.quantity > 0 && input.unitCost > 0) {
        const totalOldValue = variant.current_stock * variant.cost_price;
        const totalNewValue = input.quantity * input.unitCost;
        updatedCostPrice = (totalOldValue + totalNewValue) / newStock;
      }

      // 4. Update variant stock
      db.prepare(`
        UPDATE product_variants
        SET current_stock = ?,
            cost_price = ?,
            is_available = CASE WHEN ? > 0 THEN 1 ELSE 0 END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(newStock, updatedCostPrice, newStock, variant.id);

      // 5. Record immutable Stock Movement
      const movementId = generateSecureId('mov');
      db.prepare(`
        INSERT INTO stock_movements (
          id, variant_id, type, quantity, unit_cost, reason, reference_type, reference_id, user_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        movementId,
        variant.id,
        input.type,
        input.quantity,
        input.unitCost,
        input.reason,
        input.referenceType || null,
        input.referenceId || null,
        input.userId || null
      );

      return {
        variantId: variant.id,
        productName: variant.product_name,
        previousStock: variant.current_stock,
        newStock,
        movementId,
      };
    })();
  }

  // Stock Movement History
  static getStockMovements(filters?: { variantId?: string; limit?: number }) {
    let sql = `
      SELECT m.*, v.storage_capacity, v.color, v.sku, p.name as product_name, b.name_ar as brand_name,
             u.full_name as user_name
      FROM stock_movements m
      JOIN product_variants v ON m.variant_id = v.id
      JOIN products p ON v.product_id = p.id
      JOIN brands b ON p.brand_id = b.id
      LEFT JOIN users u ON m.user_id = u.id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (filters?.variantId) {
      sql += ' AND m.variant_id = ?';
      params.push(filters.variantId);
    }

    sql += ' ORDER BY m.created_at DESC';

    if (filters?.limit) {
      sql += ' LIMIT ?';
      params.push(filters.limit);
    }

    return db.prepare(sql).all(...params);
  }

  // Low Stock Alerts
  static getLowStockAlerts() {
    return db.prepare(`
      SELECT v.*, p.name as product_name, p.model, b.name_ar as brand_name
      FROM product_variants v
      JOIN products p ON v.product_id = p.id
      JOIN brands b ON p.brand_id = b.id
      WHERE v.current_stock <= v.alert_threshold
      ORDER BY v.current_stock ASC
    `).all();
  }

  // Inventory Audit Settlement (الجرد والتسوية)
  static performInventoryAudit(variantId: string, actualCount: number, reason: string, userId?: string) {
    if (actualCount < 0) {
      throw new Error('العدد الفعلي لا يمكن أن يكون سالباً');
    }

    const variant = db.prepare('SELECT current_stock, cost_price FROM product_variants WHERE id = ?').get(variantId) as { current_stock: number; cost_price: number } | undefined;
    if (!variant) {
      throw new Error('نسخة المنتج غير موجودة');
    }

    const diff = actualCount - variant.current_stock;
    if (diff === 0) {
      return { status: 'MATCH', message: 'العدد الفعلي مطابق لرصيد النظام، لا توجد فروقات.' };
    }

    return this.adjustStock({
      variantId,
      quantity: diff,
      type: diff > 0 ? 'ADJUSTMENT_IN' : 'ADJUSTMENT_OUT',
      unitCost: variant.cost_price,
      reason: `تسوية جرد مخزني: ${reason} (الفرق: ${diff > 0 ? '+' : ''}${diff})`,
      referenceType: 'INVENTORY_AUDIT',
      userId,
    });
  }
}
