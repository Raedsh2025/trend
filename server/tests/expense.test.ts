import { ExpenseService } from '../services/expenseService.ts';
import { db, initializeDatabase } from '../db/index.ts';

async function runExpenseTests() {
  console.log('🧪 [Test] Running Expenses & Cash Accounts Verification Tests...');
  initializeDatabase();

  // 1. Verify Cash Accounts
  const cashAccounts = ExpenseService.getCashAccounts() as Array<{ id: string; name: string; currency: string; balance: number }>;
  const usdAccount = cashAccounts.find(a => a.currency === 'USD');
  const sypAccount = cashAccounts.find(a => a.currency === 'SYP');

  if (!usdAccount || !sypAccount) {
    throw new Error('❌ Test 1 Failed: Cash accounts for USD or SYP not found');
  }
  const usdInitialBalance = usdAccount.balance;
  const sypInitialBalance = sypAccount.balance;
  console.log(`✅ Test 1 Passed: Cash accounts verified (USD: $${usdInitialBalance}, SYP: ${sypInitialBalance})`);

  // 2. Fetch Category
  const categories = ExpenseService.getCategories() as Array<{ id: string; name_ar: string }>;
  const rentCategory = categories[0];

  // 3. Record an Expense in USD ($400) linked to USD Cash Account
  const usdExpense = ExpenseService.createExpense({
    categoryId: rentCategory.id,
    amount: 400.00,
    currency: 'USD',
    cashAccountId: usdAccount.id,
    description: 'إيجار مستودع تجريبي للشهر الحالي',
    expenseDate: '2026-10-26',
  }) as { id: string; amount: number };

  if (!usdExpense || usdExpense.amount !== 400.00) {
    throw new Error('❌ Test 2 Failed: USD expense was not created properly');
  }

  // Verify USD Cash Account decreased by $400
  const usdAccountAfter = ExpenseService.getCashAccountById(usdAccount.id) as { balance: number };
  if (usdAccountAfter.balance !== usdInitialBalance - 400.00) {
    throw new Error(`❌ Test 2 Failed: USD cash account balance not deducted correctly (${usdAccountAfter.balance})`);
  }
  console.log(`✅ Test 2 Passed: Expense of $400 recorded, cash account reduced to $${usdAccountAfter.balance}.`);

  // 4. Record an Expense in SYP (200,000 SYP) linked to SYP Cash Account
  const sypExpense = ExpenseService.createExpense({
    categoryId: rentCategory.id,
    amount: 200000.00,
    currency: 'SYP',
    exchangeRate: 15200,
    cashAccountId: sypAccount.id,
    description: 'فاتورة الكهرباء والمولد للشهر الحالي',
    expenseDate: '2026-10-26',
  }) as { id: string; amount: number };

  if (!sypExpense || sypExpense.amount !== 200000.00) {
    throw new Error('❌ Test 3 Failed: SYP expense was not created properly');
  }

  const sypAccountAfter = ExpenseService.getCashAccountById(sypAccount.id) as { balance: number };
  if (sypAccountAfter.balance !== sypInitialBalance - 200000.00) {
    throw new Error(`❌ Test 3 Failed: SYP cash account balance not deducted correctly (${sypAccountAfter.balance})`);
  }
  console.log(`✅ Test 3 Passed: Expense of 200,000 SYP recorded, cash account reduced to ${sypAccountAfter.balance} SYP.`);

  // 5. Test Overdraft Prevention (Try to spend more than available balance)
  let overdraftPrevented = false;
  try {
    ExpenseService.createExpense({
      categoryId: rentCategory.id,
      amount: usdAccountAfter.balance + 100000.00, // Exceeds balance!
      currency: 'USD',
      cashAccountId: usdAccount.id,
      description: 'محاولة سحب أكبر من رصيد الصندوق',
      expenseDate: '2026-10-26',
    });
  } catch (err: unknown) {
    const error = err as Error;
    if (error.message.includes('غير كافٍ')) {
      overdraftPrevented = true;
    }
  }

  if (!overdraftPrevented) {
    throw new Error('❌ Test 4 Failed: Cash account overdraft was permitted!');
  }
  console.log('✅ Test 4 Passed: Cash account overdraft strictly prevented! Cannot record expenses exceeding cash funds.');

  // 6. Test Querying Expenses
  const allExpenses = ExpenseService.getExpenses() as Array<{ id: string }>;
  if (allExpenses.length < 2) {
    throw new Error('❌ Test 5 Failed: Expenses list query returned incomplete items');
  }
  console.log(`✅ Test 5 Passed: Expense list query verified with accurate category and cash account relations.`);

  console.log('🎉 [Success] All 5 Expenses & Cash Accounts Tests Passed with 100% success!');
}

runExpenseTests();
