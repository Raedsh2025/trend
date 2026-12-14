import bcrypt from 'bcryptjs';
import { db } from './connection.ts';

export function runSeed(): void {
  console.log('🌱 [Seed] Checking and seeding initial development data...');

  // Check if admin user already exists
  const existingUser = db.prepare('SELECT id FROM users WHERE username = ?').get('admin');
  if (existingUser) {
    console.log('ℹ️ [Seed] Database already seeded. Skipping initial seed.');
    return;
  }

  const insertSeed = db.transaction(() => {
    // 1. Company Settings
    db.prepare(`
      INSERT OR REPLACE INTO company_settings (
        id, company_name, phone, whatsapp, email, address, base_currency,
        exchange_rate_usd_to_syp, low_stock_threshold_default, enable_low_stock_alerts
      ) VALUES (
        1,
        'شركة القمة لتجارة الهواتف المحمولة بالجملة',
        '+963 944 112233',
        '963944112233',
        'info@al-qimma-phones.com',
        'دمشق - برج دمشق التجاري - صالة 402',
        'USD',
        15200,
        3,
        1
      )
    `).run();

    // 2. Admin User
    const passwordHash = bcrypt.hashSync('admin123456', 10);
    const adminId = 'usr_admin_01';
    db.prepare(`
      INSERT INTO users (id, username, email, password_hash, full_name, role, is_active)
      VALUES (?, ?, ?, ?, ?, 'ADMIN', 1)
    `).run(adminId, 'admin', 'admin@al-qimma-phones.com', passwordHash, 'مدير النظام الرئيسي');

    // 3. Brands
    const brands = [
      { id: 'brd_apple', name: 'Apple', nameAr: 'آبل', logoUrl: '/assets/brands/apple.svg' },
      { id: 'brd_samsung', name: 'Samsung', nameAr: 'سامسونج', logoUrl: '/assets/brands/samsung.svg' },
      { id: 'brd_xiaomi', name: 'Xiaomi', nameAr: 'شاومي', logoUrl: '/assets/brands/xiaomi.svg' },
    ];

    const insertBrand = db.prepare(`
      INSERT INTO brands (id, name, name_ar, logo_url, is_active)
      VALUES (?, ?, ?, ?, 1)
    `);
    brands.forEach(b => insertBrand.run(b.id, b.name, b.nameAr, b.logoUrl));

    // 4. Products & Variants
    // Apple Products
    db.prepare(`
      INSERT INTO products (id, brand_id, name, model, description, specifications, is_published)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(
      'prd_ip16pm',
      'brd_apple',
      'iPhone 16 Pro Max',
      'A3296',
      'هاتف آبل الرائد الجديد مع معالج A18 Pro، إطار تيتانيوم مصقول، وشاشة Super Retina XDR بقياس 6.9 إنش مع دعم زر التحكم بالكاميرا.',
      JSON.stringify({
        processor: 'Apple A18 Pro',
        display: '6.9" Super Retina XDR OLED 120Hz',
        ram: '8GB',
        rearCamera: '48MP Main + 48MP Ultra-Wide + 12MP 5x Telephoto',
        frontCamera: '12MP TrueDepth',
        battery: '4685 mAh',
        charging: 'Fast charge 25W MagSafe',
      })
    );

    const insertVariant = db.prepare(`
      INSERT INTO product_variants (
        id, product_id, storage_capacity, color, sku, sale_price, cost_price, current_stock, alert_threshold, is_available
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    insertVariant.run('var_ip16pm_256_dt', 'prd_ip16pm', '256GB', 'تيتانيوم صحراوي (Desert Titanium)', 'IP16PM-256-DT', 1280.00, 1200.00, 15, 3);
    insertVariant.run('var_ip16pm_512_nt', 'prd_ip16pm', '512GB', 'تيتانيوم طبيعي (Natural Titanium)', 'IP16PM-512-NT', 1480.00, 1390.00, 8, 2);

    // Apple iPhone 15
    db.prepare(`
      INSERT INTO products (id, brand_id, name, model, description, specifications, is_published)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(
      'prd_ip15',
      'brd_apple',
      'iPhone 15',
      'A3090',
      'هاتف آبل المميز مع شريحة A16 Bionic، كاميرا بدقة 48 ميغابكسل مع Dynamic Island ومنفذ USB-C العالمي.',
      JSON.stringify({
        processor: 'Apple A16 Bionic',
        display: '6.1" Super Retina XDR OLED',
        ram: '6GB',
        rearCamera: '48MP + 12MP',
        frontCamera: '12MP',
        battery: '3349 mAh',
      })
    );
    insertVariant.run('var_ip15_128_blk', 'prd_ip15', '128GB', 'أسود (Black)', 'IP15-128-BLK', 720.00, 675.00, 20, 4);
    insertVariant.run('var_ip15_128_blu', 'prd_ip15', '128GB', 'أزرق سماوي (Blue)', 'IP15-128-BLU', 720.00, 675.00, 12, 4);

    // Samsung Galaxy S24 Ultra
    db.prepare(`
      INSERT INTO products (id, brand_id, name, model, description, specifications, is_published)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(
      'prd_s24u',
      'brd_samsung',
      'Galaxy S24 Ultra 5G',
      'SM-S928B',
      'قمة هواتف سامسونج مع معالج Snapdragon 8 Gen 3 for Galaxy وقلم S-Pen مدمج وميزات الذكاء الاصطناعي Galaxy AI وإطار التيتانيوم.',
      JSON.stringify({
        processor: 'Snapdragon 8 Gen 3 (4 nm)',
        display: '6.8" Dynamic LTPO AMOLED 2X 120Hz 2600 nits',
        ram: '12GB',
        rearCamera: '200MP + 50MP 5x + 10MP 3x + 12MP Ultra-wide',
        frontCamera: '12MP',
        battery: '5000 mAh 45W',
      })
    );
    insertVariant.run('var_s24u_256_tgr', 'prd_s24u', '256GB', 'تيتانيوم رمادي (Titanium Gray)', 'S24U-256-TGR', 1060.00, 990.00, 14, 3);
    insertVariant.run('var_s24u_512_tbk', 'prd_s24u', '512GB', 'تيتانيوم أسود (Titanium Black)', 'S24U-512-TBK', 1210.00, 1140.00, 6, 2);

    // Samsung Galaxy A55
    db.prepare(`
      INSERT INTO products (id, brand_id, name, model, description, specifications, is_published)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(
      'prd_a55',
      'brd_samsung',
      'Galaxy A55 5G',
      'SM-A556E',
      'الهاتف المتوسط الأكثر مبيعاً مع تصميم زجاجي ومعدني فاخر، شاشة Super AMOLED 120Hz وكاميرا 50MP مع مانع اهتزاز OIS.',
      JSON.stringify({
        processor: 'Exynos 1480 (4 nm)',
        display: '6.6" Super AMOLED 120Hz',
        ram: '8GB',
        rearCamera: '50MP + 12MP + 5MP',
        frontCamera: '32MP',
        battery: '5000 mAh 25W',
      })
    );
    insertVariant.run('var_a55_256_nvy', 'prd_a55', '256GB', 'كحلي رائع (Awesome Navy)', 'A55-256-NVY', 340.00, 310.00, 35, 5);

    // Xiaomi 14 Ultra
    db.prepare(`
      INSERT INTO products (id, brand_id, name, model, description, specifications, is_published)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(
      'prd_mi14u',
      'brd_xiaomi',
      'Xiaomi 14 Ultra',
      '24030PN60G',
      'وحش التصوير مع منظومة عدسات Leica الرباعية بمستشعر 1 إنش كامل، ومعالج Snapdragon 8 Gen 3 وشاشة WQHD+ فائقة السطوع.',
      JSON.stringify({
        processor: 'Snapdragon 8 Gen 3',
        display: '6.73" LTPO AMOLED 120Hz Dolby Vision',
        ram: '16GB',
        rearCamera: 'Quad 50MP Leica Optics',
        frontCamera: '32MP',
        battery: '5000 mAh 90W HyperCharge',
      })
    );
    insertVariant.run('var_mi14u_512_blk', 'prd_mi14u', '512GB', 'جلد أسود (Black Nano-tech)', 'MI14U-512-BLK', 1130.00, 1050.00, 5, 2);

    // 5. Initial Customers (Wholesale dealers)
    const insertCustomer = db.prepare(`
      INSERT INTO customers (id, name, phone, email, address, notes, credit_limit)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertCustomer.run('cust_01', 'محل النور للاتصالات', '+963 933 112244', 'alnoor.phones@gmail.com', 'حلب - حي الفرقان - شارع المحطة', 'عميل جملة موثوق - سداد أسبوعي', 10000.00);
    insertCustomer.run('cust_02', 'مركز المستقبل للهواتف', '+963 944 887766', 'future.tech.damascus@gmail.com', 'دمشق - البحصة - مجمع الأندلس', 'موزع معتمد لمنطقة دمشق وريفها', 15000.00);
    insertCustomer.run('cust_03', 'معرض الأوائل للاتصالات', '+963 955 443322', 'alawaael.lattakia@gmail.com', 'اللاذقية - شارع 8 آذار', 'سداد نقدي عند الاستلام مع خصم 0.5%', 5000.00);

    // 6. Initial Suppliers
    const insertSupplier = db.prepare(`
      INSERT INTO suppliers (id, name, phone, email, address, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertSupplier.run('supp_01', 'شركة الأفق للاستيراد والتوزيع', '+971 4 2233445', 'info@alofooq-dist.ae', 'دبي - المنطقة الحرة جبل علي', 'مورد رئيسي لهواتف Apple و Samsung النسخ الدولية للشرق الأوسط');
    insertSupplier.run('supp_02', 'مجموعة الشرق للهواتف الذكية', '+971 4 3344556', 'sales@alsharq-mobiles.com', 'دبي - ديرة - سوق الجملة للاتصالات', 'مورد أجهزة Xiaomi ونسخ الهواتف العالمية مع شهادات ضمان المصنع');

    // 7. Cash Accounts
    const insertCash = db.prepare(`
      INSERT INTO cash_accounts (id, name, currency, balance, initial_balance)
      VALUES (?, ?, ?, ?, ?)
    `);
    insertCash.run('acc_usd_main', 'صندوق الشركة الرئيسي ($ USD)', 'USD', 25000.00, 25000.00);
    insertCash.run('acc_syp_main', 'صندوق الليرة السورية (SYP)', 'SYP', 15000000.00, 15000000.00);

    // 8. Expense Categories
    const insertExpCat = db.prepare(`
      INSERT INTO expense_categories (id, name, name_ar, is_active)
      VALUES (?, ?, ?, 1)
    `);
    insertExpCat.run('expcat_salaries', 'Salaries & Wages', 'رواتب وأجور الموظفين');
    insertExpCat.run('expcat_rent', 'Warehouse & Office Rent', 'إيجار المستودع والمكاتب');
    insertExpCat.run('expcat_shipping', 'Shipping & Customs Clearance', 'مصاريف الشحن والتخليص الجمركي');
    insertExpCat.run('expcat_utilities', 'Utilities & Internet', 'الكهرباء، الطاقة والإنترنت');
    insertExpCat.run('expcat_general', 'General & Maintenance', 'مصروفات مكتبية وصيانة عامة');

    // 9. Initial Stock In Movement for the variants
    const insertStockMov = db.prepare(`
      INSERT INTO stock_movements (
        id, variant_id, type, quantity, unit_cost, reason, reference_type, reference_id, user_id
      ) VALUES (?, ?, 'ADJUSTMENT_IN', ?, ?, 'رصيد افتتاحي للمستودع عند تدشين النظام', 'INITIAL_STOCK', 'INIT-2026', ?)
    `);
    insertStockMov.run('mov_init_01', 'var_ip16pm_256_dt', 15, 1200.00, adminId);
    insertStockMov.run('mov_init_02', 'var_ip16pm_512_nt', 8, 1390.00, adminId);
    insertStockMov.run('mov_init_03', 'var_ip15_128_blk', 20, 675.00, adminId);
    insertStockMov.run('mov_init_04', 'var_ip15_128_blu', 12, 675.00, adminId);
    insertStockMov.run('mov_init_05', 'var_s24u_256_tgr', 14, 990.00, adminId);
    insertStockMov.run('mov_init_06', 'var_s24u_512_tbk', 6, 1140.00, adminId);
    insertStockMov.run('mov_init_07', 'var_a55_256_nvy', 35, 310.00, adminId);
    insertStockMov.run('mov_init_08', 'var_mi14u_512_blk', 5, 1050.00, adminId);
  });

  insertSeed();
  console.log('✅ [Seed] Database seeded with initial administrative, product, and financial accounts.');
}
