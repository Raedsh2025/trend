import { PurchaseService } from '../services/purchaseService.ts';
import { db, initializeDatabase } from '../db/index.ts';

async function runPurchaseTests() {
  console.log('🧪 [Test] Running Suppliers & Purchase Operations Tests...');
  initializeDatabase();

  // 1. Create a Supplier
  const supplier = PurchaseService.createSupplier({
    name: 'مؤسسة دبي للهواتف العالمية',
    phone: '+971 50 1234567',
    email: 'contact@dubai-phones.ae',
    address: 'دبي - شارع المكتوم - مجمع الذهب والاتصالات',
    notes: 'مورد معتمد للكميات الكبيرة',
  }) as { id: string; name: string };

  if (!supplier || supplier.name !== 'مؤسسة دبي للهواتف العالمية') {
    throw new Error('❌ Test 1 Failed: Supplier creation failed');
  }
  console.log(`✅ Test 1 Passed: Supplier created successfully (${supplier.name})`);

  // Pick a phone variant to purchase
  const variant = db.prepare('SELECT id, sku, current_stock, cost_price FROM product_variants LIMIT 1').get() as {
    id: string;
    sku: string;
    current_stock: number;
    cost_price: number;
  };
  const stockBeforeDraft = variant.current_stock;

  // 2. Create Draft Purchase Invoice (10 units @ $900 each)
  const invoice = PurchaseService.createDraftInvoice({
    supplierId: supplier.id,
    invoiceDate: '2026-10-26',
    items: [
      {
        variantId: variant.id,
        quantity: 10,
        unitCost: 900.00,
        discount: 100.00, // $100 discount on the batch
      },
    ],
    notes: 'فاتورة تجريبية للاختبار',
  }) as unknown as { id: string; status: string; total: number; invoice_number: string };

  if (!invoice || invoice.status !== 'DRAFT') {
    throw new Error('❌ Test 2 Failed: Invoice was not created as DRAFT');
  }

  // Verify stock remained unchanged in DRAFT
  const stockAfterDraft = (db.prepare('SELECT current_stock FROM product_variants WHERE id = ?').get(variant.id) as { current_stock: number }).current_stock;
  if (stockAfterDraft !== stockBeforeDraft) {
    throw new Error(`❌ Test 2 Failed: Draft invoice modified stock prematurely! (${stockBeforeDraft} -> ${stockAfterDraft})`);
  }
  console.log(`✅ Test 2 Passed: Draft invoice created (${invoice.invoice_number}, Total: $${invoice.total}) without affecting stock.`);

  // 3. Post Invoice (اعتماد الفاتورة)
  const postedInvoice = PurchaseService.postInvoice(invoice.id) as unknown as { status: string; remaining_amount: number; total: number };
  if (postedInvoice.status !== 'POSTED') {
    throw new Error('❌ Test 3 Failed: Invoice status is not POSTED');
  }

  // Verify stock increased by +10
  const stockAfterPost = (db.prepare('SELECT current_stock FROM product_variants WHERE id = ?').get(variant.id) as { current_stock: number }).current_stock;
  if (stockAfterPost !== stockBeforeDraft + 10) {
    throw new Error(`❌ Test 3 Failed: Stock did not increase by 10 (was ${stockBeforeDraft}, now ${stockAfterPost})`);
  }

  // Verify remaining debt matches total
  if (postedInvoice.remaining_amount !== postedInvoice.total) {
    throw new Error(`❌ Test 3 Failed: Remaining amount mismatch ($${postedInvoice.remaining_amount} vs $${postedInvoice.total})`);
  }
  console.log(`✅ Test 3 Passed: Invoice posted atomically: warehouse stock increased by +10 (total now ${stockAfterPost}) and debt established.`);

  // 4. Critical Test: Duplicate Posting Prevention (منع الاعتماد المكرر)
  let duplicatePrevented = false;
  try {
    PurchaseService.postInvoice(invoice.id);
  } catch (err: unknown) {
    const error = err as Error;
    if (error.message.includes('معتمدة مسبقاً')) {
      duplicatePrevented = true;
    }
  }

  if (!duplicatePrevented) {
    throw new Error('❌ Test 4 Failed: Duplicate posting was allowed!');
  }

  // Confirm stock was not doubled
  const stockAfterDuplicateAttempt = (db.prepare('SELECT current_stock FROM product_variants WHERE id = ?').get(variant.id) as { current_stock: number }).current_stock;
  if (stockAfterDuplicateAttempt !== stockAfterPost) {
    throw new Error('❌ Test 4 Failed: Duplicate posting modified stock!');
  }
  console.log('✅ Test 4 Passed: Duplicate posting strictly prevented! Stock was not doubled.');

  console.log('🎉 [Success] All 4 Supplier & Purchase Operations Tests Passed with 100% success!');
}

runPurchaseTests();
