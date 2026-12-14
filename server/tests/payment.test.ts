import { PaymentService } from '../services/paymentService.ts';
import { SalesService } from '../services/salesService.ts';
import { InventoryService } from '../services/inventoryService.ts';
import { db, initializeDatabase } from '../db/index.ts';

async function runPaymentTests() {
  console.log('🧪 [Test] Running Critical Payment & Allocation Tests (Section 9 Specification)...');
  initializeDatabase();

  // Setup: Customer & Product with Stock
  const brand = InventoryService.createBrand({
    name: 'Payment Test Brand',
    nameAr: 'ماركة اختبار الدفعات',
  }) as { id: string };

  const product = InventoryService.createProduct({
    brandId: brand.id,
    name: 'Phone For Payment Test',
    model: 'PAY-100',
    variants: [
      {
        storageCapacity: '128GB',
        color: 'فضي',
        sku: 'PAY-TEST-VAR',
        salePrice: 500.00,
        costPrice: 400.00,
        initialStock: 10,
      },
    ],
  }) as unknown as { variants: Array<{ id: string }> };

  const variantId = product.variants[0].id;

  const customer = SalesService.createCustomer({
    name: 'شركة الأمل للتوزيع',
    phone: '+963 944 555666',
  }) as { id: string };

  // Step 1: Create and Post Sales Invoice of $500 (1 unit @ $500)
  const draft = SalesService.createDraftInvoice({
    customerId: customer.id,
    invoiceDate: '2026-10-26',
    items: [
      {
        variantId,
        quantity: 1,
        unitPrice: 500.00,
      },
    ],
  }) as unknown as { id: string };

  const postedSale = SalesService.postInvoice(draft.id) as unknown as {
    id: string;
    total: number;
    paid_amount: number;
    remaining_amount: number;
    invoice_number: string;
  };

  if (postedSale.total !== 500.00 || postedSale.remaining_amount !== 500.00 || postedSale.paid_amount !== 0) {
    throw new Error('❌ Step 1 Failed: Initial posted invoice numbers incorrect');
  }
  console.log(`✅ Step 1 Passed: Sales invoice created and posted ($500.00, Remaining: $500.00).`);

  // Step 2 & 3: Record Payment of $200 allocated to this invoice
  PaymentService.createPayment({
    type: 'CUSTOMER_RECEIPT',
    partyType: 'CUSTOMER',
    customerId: customer.id,
    amount: 200.00,
    paymentDate: '2026-10-26',
    allocations: [
      {
        invoiceType: 'SALES',
        invoiceId: postedSale.id,
        amount: 200.00,
      },
    ],
  });

  // Verify remaining is $300
  const invoiceAfterFirstPay = db.prepare('SELECT paid_amount, remaining_amount FROM sales_invoices WHERE id = ?').get(postedSale.id) as {
    paid_amount: number;
    remaining_amount: number;
  };

  if (invoiceAfterFirstPay.paid_amount !== 200.00 || invoiceAfterFirstPay.remaining_amount !== 300.00) {
    throw new Error(`❌ Step 3 Failed: Expected paid $200 and remaining $300, got paid ${invoiceAfterFirstPay.paid_amount}, remaining ${invoiceAfterFirstPay.remaining_amount}`);
  }
  console.log('✅ Step 2 & 3 Passed: Payment of $200 recorded. Remaining amount is $300.00 (Partially Paid).');

  // Step 4 & 5: Record Payment of $300 allocated to this invoice
  PaymentService.createPayment({
    type: 'CUSTOMER_RECEIPT',
    partyType: 'CUSTOMER',
    customerId: customer.id,
    amount: 300.00,
    paymentDate: '2026-10-26',
    allocations: [
      {
        invoiceType: 'SALES',
        invoiceId: postedSale.id,
        amount: 300.00,
      },
    ],
  });

  // Verify remaining is $0 (Fully Paid)
  const invoiceAfterSecondPay = db.prepare('SELECT paid_amount, remaining_amount FROM sales_invoices WHERE id = ?').get(postedSale.id) as {
    paid_amount: number;
    remaining_amount: number;
  };

  if (invoiceAfterSecondPay.paid_amount !== 500.00 || invoiceAfterSecondPay.remaining_amount !== 0.00) {
    throw new Error(`❌ Step 5 Failed: Expected paid $500 and remaining $0, got paid ${invoiceAfterSecondPay.paid_amount}, remaining ${invoiceAfterSecondPay.remaining_amount}`);
  }
  console.log('✅ Step 4 & 5 Passed: Payment of $300 recorded. Remaining amount is $0.00 (Fully Paid).');

  // Step 6: Critical Test - Over-Allocation Rejection
  let overAllocRejected = false;
  try {
    PaymentService.createPayment({
      type: 'CUSTOMER_RECEIPT',
      partyType: 'CUSTOMER',
      customerId: customer.id,
      amount: 50.00,
      paymentDate: '2026-10-26',
      allocations: [
        {
          invoiceType: 'SALES',
          invoiceId: postedSale.id,
          amount: 50.00, // Invoice remaining is 0!
        },
      ],
    });
  } catch (err: unknown) {
    const error = err as Error;
    if (error.message.includes('أكبر من الرصيد المتبقي')) {
      overAllocRejected = true;
    }
  }

  if (!overAllocRejected) {
    throw new Error('❌ Step 6 Failed: Over-allocation was NOT rejected!');
  }
  console.log('✅ Step 6 Passed: Over-allocation strictly rejected! Cannot allocate more than remaining invoice balance.');

  // Step 7: Verify Customer Statement of Account
  const statement = PaymentService.getCustomerStatement(customer.id);
  if (statement.summary.totalDebit !== 500.00 || statement.summary.totalCredit !== 500.00 || statement.summary.outstandingBalance !== 0.00) {
    throw new Error(`❌ Step 7 Failed: Statement summary mismatch: ${JSON.stringify(statement.summary)}`);
  }
  if (statement.transactions.length !== 3) {
    throw new Error(`❌ Step 7 Failed: Expected 3 ledger transactions, got ${statement.transactions.length}`);
  }
  console.log(`✅ Step 7 Passed: Customer Statement verified! (Debit: $${statement.summary.totalDebit}, Credit: $${statement.summary.totalCredit}, Balance: $${statement.summary.outstandingBalance})`);

  console.log('🎉 [Success] All 7 Critical Payment & Statement Tests Passed with 100% success!');
}

runPaymentTests();
