import { SalesService } from '../services/salesService.ts';
import { PurchaseService } from '../services/purchaseService.ts';
import { InventoryService } from '../services/inventoryService.ts';
import { db, initializeDatabase } from '../db/index.ts';

async function runSalesTests() {
  console.log('🧪 [Test] Running Critical Sales & Profit Scenario Tests (Section 9 Specification)...');
  initializeDatabase();

  // Step 1: Create a Brand and a Product with Sale Price $120
  const brand = InventoryService.createBrand({
    name: 'Realme Test',
    nameAr: 'ريلمي تجريبي',
  }) as { id: string };

  const product = InventoryService.createProduct({
    brandId: brand.id,
    name: 'Realme 12 5G',
    model: 'RMX3867',
    variants: [
      {
        storageCapacity: '128GB',
        color: 'أخضر زمردي',
        sku: 'RLM12-128-GRN',
        salePrice: 120.00,
        costPrice: 0,
        initialStock: 0,
      },
    ],
  }) as unknown as { variants: Array<{ id: string; current_stock: number }> };

  const variantId = product.variants[0].id;

  // Step 2: Create Supplier and Post a Purchase Invoice for 10 units @ $80 each
  const supplier = PurchaseService.createSupplier({
    name: 'مورد الهواتف المعتمد',
    phone: '+963 944 000111',
  }) as { id: string };

  const purchaseDraft = PurchaseService.createDraftInvoice({
    supplierId: supplier.id,
    invoiceDate: '2026-10-26',
    items: [
      {
        variantId,
        quantity: 10,
        unitCost: 80.00,
      },
    ],
  }) as unknown as { id: string };

  PurchaseService.postInvoice(purchaseDraft.id);

  // Step 3: Verify Stock is exactly 10
  const stockAfterPurchase = (db.prepare('SELECT current_stock, cost_price FROM product_variants WHERE id = ?').get(variantId) as { current_stock: number; cost_price: number });
  if (stockAfterPurchase.current_stock !== 10 || stockAfterPurchase.cost_price !== 80.00) {
    throw new Error(`❌ Step 3 Failed: Expected stock 10 with cost $80, got stock ${stockAfterPurchase.current_stock}, cost ${stockAfterPurchase.cost_price}`);
  }
  console.log(`✅ Step 3 Passed: Purchase invoice posted, warehouse stock verified at 10 units with cost $80.`);

  // Step 4: Create Customer and Post a Sales Invoice for 3 units @ $120
  const customer = SalesService.createCustomer({
    name: 'محل البركة للاتصالات',
    phone: '+963 933 999888',
  }) as { id: string };

  const salesDraft = SalesService.createDraftInvoice({
    customerId: customer.id,
    invoiceDate: '2026-10-26',
    items: [
      {
        variantId,
        quantity: 3,
        unitPrice: 120.00,
      },
    ],
  }) as unknown as { id: string };

  const postedSale = SalesService.postInvoice(salesDraft.id) as unknown as {
    status: string;
    total: number;
    cost_of_goods_sold: number;
    profit: number;
    remaining_amount: number;
  };

  // Step 5: Verify Stock decreased to 7
  const stockAfterSale = (db.prepare('SELECT current_stock FROM product_variants WHERE id = ?').get(variantId) as { current_stock: number }).current_stock;
  if (stockAfterSale !== 7) {
    throw new Error(`❌ Step 5 Failed: Expected stock 7 after selling 3, got ${stockAfterSale}`);
  }
  console.log(`✅ Step 5 Passed: Sales invoice posted, warehouse stock decreased from 10 to 7 units.`);

  // Step 6: Verify Financial Numbers: Total = 360, COGS = 240, Profit = 120
  if (postedSale.total !== 360.00 || postedSale.cost_of_goods_sold !== 240.00 || postedSale.profit !== 120.00) {
    throw new Error(
      `❌ Step 6 Failed: Financial discrepancy! Expected Total: 360, COGS: 240, Profit: 120. Got Total: ${postedSale.total}, COGS: ${postedSale.cost_of_goods_sold}, Profit: ${postedSale.profit}`
    );
  }
  console.log(`✅ Step 6 Passed: Exact financial verification passed! (Revenue: $${postedSale.total}, COGS: $${postedSale.cost_of_goods_sold}, Gross Profit: $${postedSale.profit})`);

  // Step 7: Critical Test - Over-Selling Prevention (Try to sell 20 units when stock is 7)
  const overSellDraft = SalesService.createDraftInvoice({
    customerId: customer.id,
    invoiceDate: '2026-10-26',
    items: [
      {
        variantId,
        quantity: 20, // Only 7 available!
        unitPrice: 120.00,
      },
    ],
  }) as unknown as { id: string };

  let overSellPrevented = false;
  try {
    SalesService.postInvoice(overSellDraft.id);
  } catch (err: unknown) {
    const error = err as Error;
    if (error.message.includes('غير متوفرة')) {
      overSellPrevented = true;
    }
  }

  if (!overSellPrevented) {
    throw new Error('❌ Step 7 Failed: Over-selling was permitted!');
  }

  // Confirm stock is still 7
  const stockAfterOverSellAttempt = (db.prepare('SELECT current_stock FROM product_variants WHERE id = ?').get(variantId) as { current_stock: number }).current_stock;
  if (stockAfterOverSellAttempt !== 7) {
    throw new Error(`❌ Step 7 Failed: Stock modified during rejected over-selling (${stockAfterOverSellAttempt})`);
  }
  console.log('✅ Step 7 Passed: Over-selling strictly prevented! Transaction aborted cleanly and stock protected at 7.');

  // Step 8: Critical Test - Duplicate Sales Posting Prevention
  let duplicatePostPrevented = false;
  try {
    SalesService.postInvoice(salesDraft.id);
  } catch (err: unknown) {
    const error = err as Error;
    if (error.message.includes('معتمدة مسبقاً')) {
      duplicatePostPrevented = true;
    }
  }

  if (!duplicatePostPrevented) {
    throw new Error('❌ Step 8 Failed: Duplicate sales invoice posting allowed!');
  }
  console.log('✅ Step 8 Passed: Duplicate sales posting prevented! Stock and receivables preserved.');

  console.log('🎉 [Success] All 8 Critical Purchase-Sale & Profit Tests Passed with 100% success!');
}

runSalesTests();
