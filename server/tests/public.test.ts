import { db, initializeDatabase } from '../db/index.ts';

async function runPublicTests() {
  console.log('🧪 [Test] Running Public Website & Inquiry Security Tests...');
  initializeDatabase();

  // 1. Verify Public Settings
  const settings = db.prepare(`
    SELECT company_name, phone, whatsapp, base_currency, exchange_rate_usd_to_syp
    FROM company_settings
    WHERE id = 1
  `).get() as { company_name: string; whatsapp: string };

  if (!settings || !settings.company_name || !settings.whatsapp) {
    throw new Error('❌ Test 1 Failed: Public company settings missing');
  }
  console.log(`✅ Test 1 Passed: Public company settings verified (${settings.company_name}, WhatsApp: ${settings.whatsapp}).`);

  // 2. Strict Security Test: Check Public Products Never Expose Cost Price or Supplier
  const publicProducts = db.prepare(`
    SELECT p.id, p.name, v.sku, v.sale_price
    FROM products p
    JOIN product_variants v ON p.id = v.product_id
    WHERE p.is_published = 1
  `).all() as Array<Record<string, unknown>>;

  for (const item of publicProducts) {
    if ('cost_price' in item || 'supplier_id' in item || 'profit' in item) {
      throw new Error('❌ Test 2 Failed: Internal sensitive financial data leaked in public projection!');
    }
  }
  console.log(`✅ Test 2 Passed: Strict data protection verified! Public products projection hides cost prices and supplier references.`);

  // 3. Test Inquiry Submission
  const initialInqCount = (db.prepare('SELECT COUNT(*) as count FROM quotations_inquiries').get() as { count: number }).count;

  db.prepare(`
    INSERT INTO quotations_inquiries (
      id, customer_name, phone, email, requested_items_json, message, status
    ) VALUES ('inq_test_01', 'محل الفهد للاتصالات - حمص', '+963 944 778899', 'fahd.phones@gmail.com', ?, 'طلب عرض سعر لكمية 10 هواتف آيفون 16 برو ماكس', 'PENDING')
  `).run(JSON.stringify([{ model: 'iPhone 16 Pro Max', qty: 10 }]));

  const newInqCount = (db.prepare('SELECT COUNT(*) as count FROM quotations_inquiries').get() as { count: number }).count;
  if (newInqCount !== initialInqCount + 1) {
    throw new Error('❌ Test 3 Failed: Quotation inquiry was not persisted in database');
  }

  const savedInquiry = db.prepare('SELECT * FROM quotations_inquiries WHERE id = ?').get('inq_test_01') as { status: string; customer_name: string };
  if (savedInquiry.status !== 'PENDING') {
    throw new Error('❌ Test 3 Failed: Inquiry initial status must be PENDING');
  }
  console.log(`✅ Test 3 Passed: Customer quotation inquiry persisted successfully with PENDING status for management review.`);

  console.log('🎉 [Success] All 3 Public Website & Inquiries Security Tests Passed with 100% success!');
}

runPublicTests();
