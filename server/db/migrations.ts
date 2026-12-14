import { db } from './connection.ts';

export function runMigrations(): void {
  console.log('🔄 [Migrations] Running database migrations...');

  db.exec(`
    -- 1. Users Table
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT CHECK(role IN ('ADMIN', 'MANAGER', 'STAFF')) NOT NULL DEFAULT 'STAFF',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 2. Audit Log
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id TEXT,
      details TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    -- 3. Company Settings
    CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      company_name TEXT NOT NULL,
      phone TEXT,
      whatsapp TEXT,
      email TEXT,
      address TEXT,
      base_currency TEXT NOT NULL DEFAULT 'USD',
      exchange_rate_usd_to_syp REAL NOT NULL DEFAULT 15000,
      low_stock_threshold_default INTEGER NOT NULL DEFAULT 3,
      enable_low_stock_alerts INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. Brands Table
    CREATE TABLE IF NOT EXISTS brands (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      logo_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 5. Products Table
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      brand_id TEXT NOT NULL,
      name TEXT NOT NULL,
      model TEXT NOT NULL,
      description TEXT,
      specifications TEXT, -- JSON string for processor, display, cameras, battery
      is_published INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (brand_id) REFERENCES brands(id) ON DELETE RESTRICT
    );

    -- 6. Product Variants Table
    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      storage_capacity TEXT NOT NULL,
      color TEXT NOT NULL,
      sku TEXT UNIQUE NOT NULL,
      sale_price REAL NOT NULL, -- Fixed wholesale sale price in base currency (USD)
      cost_price REAL NOT NULL DEFAULT 0, -- Moving weighted average cost price
      current_stock INTEGER NOT NULL DEFAULT 0,
      alert_threshold INTEGER NOT NULL DEFAULT 3,
      is_available INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    -- 7. Product Images Table
    CREATE TABLE IF NOT EXISTS product_images (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      url TEXT NOT NULL,
      is_primary INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      alt_text TEXT,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    -- 8. Stock Movements Table
    CREATE TABLE IF NOT EXISTS stock_movements (
      id TEXT PRIMARY KEY,
      variant_id TEXT NOT NULL,
      type TEXT CHECK(type IN ('PURCHASE_IN', 'SALE_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RETURN_IN')) NOT NULL,
      quantity INTEGER NOT NULL, -- Positive for IN, Negative for OUT
      unit_cost REAL NOT NULL,
      reason TEXT NOT NULL,
      reference_type TEXT, -- 'PURCHASE_INVOICE', 'SALES_INVOICE', 'INVENTORY_AUDIT'
      reference_id TEXT,
      user_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (variant_id) REFERENCES product_variants(id) ON DELETE RESTRICT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );








    -- 16. Quotations and Inquiries Table (from Public Website)
    CREATE TABLE IF NOT EXISTS quotations_inquiries (
      id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      requested_items_json TEXT,
      message TEXT,
      status TEXT CHECK(status IN ('PENDING', 'CONTACTED', 'CONVERTED', 'REJECTED')) NOT NULL DEFAULT 'PENDING',
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );





    -- Indexes for High Performance Queries
    CREATE INDEX IF NOT EXISTS idx_products_brand ON products(brand_id);
    CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
    CREATE INDEX IF NOT EXISTS idx_variants_sku ON product_variants(sku);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_variant ON stock_movements(variant_id);
    CREATE INDEX IF NOT EXISTS idx_stock_movements_ref ON stock_movements(reference_type, reference_id);
  `);


  // Remove legacy wholesale ERP tables no longer used by the TREND Phone showcase.
  // Child tables are dropped before their referenced parents.
  db.exec(`
    DROP TABLE IF EXISTS payment_allocations;
    DROP TABLE IF EXISTS payments;
    DROP TABLE IF EXISTS purchase_items;
    DROP TABLE IF EXISTS sales_items;
    DROP TABLE IF EXISTS expenses;
    DROP TABLE IF EXISTS purchase_invoices;
    DROP TABLE IF EXISTS sales_invoices;
    DROP TABLE IF EXISTS expense_categories;
    DROP TABLE IF EXISTS cash_accounts;
    DROP TABLE IF EXISTS suppliers;
    DROP TABLE IF EXISTS customers;
  `);

  // Additive, idempotent migration for databases created before phone archiving.
  const productColumns = db.prepare('PRAGMA table_info(products)').all() as Array<{ name: string }>;
  if (!productColumns.some((column) => column.name === 'is_archived')) {
    db.exec('ALTER TABLE products ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_products_archived ON products(is_archived)');

  // Apply the company contact details supplied for TREND Phone to existing databases.
  db.prepare(`UPDATE company_settings SET company_name = ?, phone = ?, whatsapp = ?, address = ? WHERE id = 1`)
    .run('TREND Phone', '+963 986 727 493', '963986727493', 'سوريا - حمص');

  console.log('✅ [Migrations] Database schema & indexes created successfully.');
}
