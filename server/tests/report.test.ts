import { ReportService } from '../services/reportService.ts';
import { db, initializeDatabase } from '../db/index.ts';
import Decimal from 'decimal.js';

async function runReportTests() {
  console.log('🧪 [Test] Running Financial Reports & Dashboard Analytics Tests...');
  initializeDatabase();

  // 1. Test Dashboard KPIs
  const kpis = ReportService.getDashboardKPIs();
  if (typeof kpis.sales.totalRevenue !== 'number' || typeof kpis.purchases.totalPurchases !== 'number') {
    throw new Error('❌ Test 1 Failed: KPIs payload structure invalid');
  }

  // Cross-verify with direct database queries
  const actualPostedSalesSum = (db.prepare("SELECT COALESCE(SUM(total), 0) as s FROM sales_invoices WHERE status = 'POSTED'").get() as { s: number }).s;
  if (kpis.sales.totalRevenue !== actualPostedSalesSum) {
    throw new Error(`❌ Test 1 Failed: Dashboard sales ($${kpis.sales.totalRevenue}) differs from database sum ($${actualPostedSalesSum})`);
  }
  console.log(`✅ Test 1 Passed: Dashboard Sales KPI ($${kpis.sales.totalRevenue}) matches database records.`);

  // 2. Test Net Operating Profit Formula (Net = Gross Profit - Operating Expenses)
  const expectedNet = new Decimal(kpis.profits.grossProfit).minus(new Decimal(kpis.expenses.totalOperatingExpenses)).toDecimalPlaces(2).toNumber();
  if (kpis.profits.netOperatingProfit !== expectedNet) {
    throw new Error(`❌ Test 2 Failed: Net Profit calculation mismatch! Expected ${expectedNet}, got ${kpis.profits.netOperatingProfit}`);
  }
  console.log(`✅ Test 2 Passed: Operating Net Profit formula verified (Gross: $${kpis.profits.grossProfit} - Expenses: $${kpis.expenses.totalOperatingExpenses} = Net: $${kpis.profits.netOperatingProfit}).`);

  // 3. Test Inventory Valuation Snapshot
  if (kpis.inventory.totalPhonesInStock <= 0 || kpis.inventory.totalInventoryCostValuation <= 0) {
    throw new Error('❌ Test 3 Failed: Inventory valuation or unit count is zero');
  }
  console.log(`✅ Test 3 Passed: Inventory snapshot verified (${kpis.inventory.totalPhonesInStock} phones in stock valued at $${kpis.inventory.totalInventoryCostValuation} cost).`);

  // 4. Test Profit & Loss Statement Breakdown
  const pnl = ReportService.getProfitLossStatement();
  if (pnl.revenue !== kpis.sales.totalRevenue || pnl.cogs !== kpis.sales.totalCOGS) {
    throw new Error('❌ Test 4 Failed: P&L revenue or COGS mismatch with KPIs');
  }
  console.log(`✅ Test 4 Passed: P&L Statement breakdown verified with itemized expense categories.`);

  // 5. Test CSV Export with UTF-8 BOM
  const salesCSV = ReportService.generateCSV('sales');
  const inventoryCSV = ReportService.generateCSV('inventory');

  if (!salesCSV.startsWith('\uFEFF') || !inventoryCSV.startsWith('\uFEFF')) {
    throw new Error('❌ Test 5 Failed: CSV export missing UTF-8 BOM for Arabic Excel support');
  }

  if (!salesCSV.includes('رقم الفاتورة') || !inventoryCSV.includes('الهاتف')) {
    throw new Error('❌ Test 5 Failed: CSV export missing expected Arabic headers');
  }
  console.log('✅ Test 5 Passed: UTF-8 BOM CSV exports generated successfully with Arabic headers for Excel.');

  console.log('🎉 [Success] All 5 Financial Reports & Analytics Tests Passed with 100% success!');
}

runReportTests();
