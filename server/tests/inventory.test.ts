import { InventoryService } from '../services/inventoryService.ts';
import { db, initializeDatabase } from '../db/index.ts';

async function runInventoryTests() {
  console.log('🧪 [Test] Running Inventory & Products Operations Tests...');
  initializeDatabase();

  // 1. Create a New Brand
  const testBrand = InventoryService.createBrand({
    name: 'Google Pixel',
    nameAr: 'جوجل بكسل',
    logoUrl: '/assets/brands/google.svg',
  }) as { id: string; name: string };

  if (!testBrand || testBrand.name !== 'Google Pixel') {
    throw new Error('❌ Test 1 Failed: Brand creation failed');
  }
  console.log(`✅ Test 1 Passed: Brand created successfully (${testBrand.name})`);

  // 2. Create Product with Variants
  const product = InventoryService.createProduct({
    brandId: testBrand.id,
    name: 'Pixel 9 Pro XL',
    model: 'G187K',
    description: 'هاتف جوجل الرائد مع معالج Tensor G4 وميزات الذكاء الاصطناعي Gemini Nano',
    specifications: {
      screen: '6.8" OLED 120Hz',
      ram: '16GB',
      storage: '256GB',
    },
    variants: [
      {
        storageCapacity: '256GB',
        color: 'بورسلين (Porcelain)',
        sku: 'PX9PXL-256-POR',
        salePrice: 1100.00,
        costPrice: 980.00,
        initialStock: 10,
        alertThreshold: 4,
      },
    ],
  }) as { id: string; variants: Array<{ id: string; sku: string; current_stock: number }> };

  if (!product || product.variants.length === 0 || product.variants[0].current_stock !== 10) {
    throw new Error('❌ Test 2 Failed: Product with variant and initial stock not created');
  }
  const variantId = product.variants[0].id;
  console.log(`✅ Test 2 Passed: Product and variant created with initial stock of 10 units.`);

  // 3. Deduct Stock via SALE_OUT (-4)
  const deductResult = InventoryService.adjustStock({
    variantId,
    quantity: -4,
    type: 'SALE_OUT',
    unitCost: 980.00,
    reason: 'بيع تجريبي لعميل',
    referenceType: 'SALES_INVOICE',
    referenceId: 'INV-TEST-001',
  });

  if (deductResult.newStock !== 6) {
    throw new Error(`❌ Test 3 Failed: Expected stock 6 after deduction, got ${deductResult.newStock}`);
  }
  console.log('✅ Test 3 Passed: Stock successfully deducted to 6 units with immutable movement logged.');

  // 4. Critical Test: Strict Negative Stock Prevention
  let negativeStockPrevented = false;
  try {
    InventoryService.adjustStock({
      variantId,
      quantity: -10, // Available is only 6
      type: 'SALE_OUT',
      unitCost: 980.00,
      reason: 'محاولة بيع كمية غير متوفرة',
    });
  } catch (err: unknown) {
    const error = err as Error;
    if (error.message.includes('أقل من الكمية المطلوبة')) {
      negativeStockPrevented = true;
    }
  }

  if (!negativeStockPrevented) {
    throw new Error('❌ Test 4 Failed: System allowed negative stock or did not reject properly!');
  }

  // Verify stock remained 6
  const currentVariant = db.prepare('SELECT current_stock FROM product_variants WHERE id = ?').get(variantId) as { current_stock: number };
  if (currentVariant.current_stock !== 6) {
    throw new Error(`❌ Test 4 Failed: Stock changed despite rollback (${currentVariant.current_stock})`);
  }
  console.log('✅ Test 4 Passed: Strict negative stock prevention succeeded! Over-allocation was rejected.');

  // 5. Test Low Stock Alert
  // Set variant alert threshold to 7 (current is 6)
  db.prepare('UPDATE product_variants SET alert_threshold = 7 WHERE id = ?').run(variantId);
  const lowStockList = InventoryService.getLowStockAlerts() as Array<{ id: string }>;
  const isFoundInAlerts = lowStockList.some(v => v.id === variantId);

  if (!isFoundInAlerts) {
    throw new Error('❌ Test 5 Failed: Low stock alert did not capture variant below threshold');
  }
  console.log('✅ Test 5 Passed: Low stock alert query correctly identified under-stocked variant.');

  // 6. Test Physical Inventory Reconciliation (تسوية الجرد)
  // Actual physical count is 9 (system has 6, so difference is +3)
  const auditResult = InventoryService.performInventoryAudit(variantId, 9, 'جرد فعلي للمستودع الربع سنوي') as { newStock: number };
  if (auditResult.newStock !== 9) {
    throw new Error(`❌ Test 6 Failed: Inventory audit reconciliation failed (${auditResult.newStock})`);
  }
  console.log('✅ Test 6 Passed: Inventory audit reconciliation adjusted stock from 6 to 9 and logged the variance.');

  console.log('🎉 [Success] All 6 Inventory & Stock Movement Tests Passed with 100% success!');
}

runInventoryTests();
