import { db, initializeDatabase } from '../db/index.ts';

function runDbTest() {
  console.log('🧪 [Test] Running Database Verification Tests...');

  // Initialize DB & Seed
  initializeDatabase();

  // Test 1: Check Company Settings
  const settings = db.prepare('SELECT * FROM company_settings WHERE id = 1').get() as { company_name: string; base_currency: string; exchange_rate_usd_to_syp: number };
  if (!settings || settings.base_currency !== 'USD') {
    throw new Error('❌ Test 1 Failed: Company settings invalid');
  }
  console.log(`✅ Test 1 Passed: Company settings found (${settings.company_name}, Base: ${settings.base_currency}, Exchange: ${settings.exchange_rate_usd_to_syp} SYP)`);

  // Test 2: Check Admin User
  const admin = db.prepare('SELECT id, username, role, is_active FROM users WHERE username = ?').get('admin') as { username: string; role: string };
  if (!admin || admin.role !== 'ADMIN') {
    throw new Error('❌ Test 2 Failed: Admin user not created properly');
  }
  console.log(`✅ Test 2 Passed: Admin user exists with role ${admin.role}`);

  // Test 3: Check Brands & Products
  const brandsCount = (db.prepare('SELECT COUNT(*) as count FROM brands').get() as { count: number }).count;
  const productsCount = (db.prepare('SELECT COUNT(*) as count FROM products').get() as { count: number }).count;
  const variantsCount = (db.prepare('SELECT COUNT(*) as count FROM product_variants').get() as { count: number }).count;

  if (brandsCount < 3 || productsCount < 5 || variantsCount < 7) {
    throw new Error(`❌ Test 3 Failed: Seed products count low (Brands: ${brandsCount}, Products: ${productsCount}, Variants: ${variantsCount})`);
  }
  console.log(`✅ Test 3 Passed: Brands (${brandsCount}), Products (${productsCount}), Variants (${variantsCount})`);

  // Test 4: Check Stock Movements Integrity
  const totalStockInVariants = (db.prepare('SELECT SUM(current_stock) as sum FROM product_variants').get() as { sum: number }).sum;
  const totalStockInMovements = (db.prepare("SELECT SUM(quantity) as sum FROM stock_movements WHERE type = 'ADJUSTMENT_IN'").get() as { sum: number }).sum;

  if (totalStockInVariants !== totalStockInMovements) {
    throw new Error(`❌ Test 4 Failed: Stock discrepancy (${totalStockInVariants} vs ${totalStockInMovements})`);
  }
  console.log(`✅ Test 4 Passed: Stock movements match variant balances (${totalStockInVariants} total phones in warehouse)`);

  // Test 5: Verify Foreign Key Enforcement
  let fkCaught = false;
  try {
    // Attempt inserting variant for non-existent product
    db.prepare(`
      INSERT INTO product_variants (id, product_id, storage_capacity, color, sku, sale_price)
      VALUES ('fake_var', 'fake_product_id', '128GB', 'Black', 'FAKE-SKU-999', 100)
    `).run();
  } catch {
    fkCaught = true;
  }

  if (!fkCaught) {
    throw new Error('❌ Test 5 Failed: Foreign key constraint was NOT enforced!');
  }
  console.log('✅ Test 5 Passed: Foreign key constraint successfully prevented orphaned records.');

  console.log('🎉 [Success] All 5 Database Integrity Tests Passed with 100% success!');
}

runDbTest();
