import { Router, Request, Response } from 'express';
import { ReportService } from '../../services/reportService.ts';
import { requireAuth } from '../../middleware/auth.ts';

export const reportsAdminRouter = Router();

reportsAdminRouter.use(requireAuth);

// 1. Dashboard KPIs
reportsAdminRouter.get('/reports/dashboard', (req: Request, res: Response) => {
  const { startDate, endDate } = req.query;
  const kpis = ReportService.getDashboardKPIs({
    startDate: startDate as string | undefined,
    endDate: endDate as string | undefined,
  });

  res.json({ success: true, data: kpis });
});

// 2. Sales Report by Product
reportsAdminRouter.get('/reports/sales', (req: Request, res: Response) => {
  const { startDate, endDate, brandId } = req.query;
  const sales = ReportService.getSalesReport({
    startDate: startDate as string | undefined,
    endDate: endDate as string | undefined,
    brandId: brandId as string | undefined,
  });

  res.json({ success: true, data: sales });
});

// 3. Purchases Report by Supplier
reportsAdminRouter.get('/reports/purchases', (req: Request, res: Response) => {
  const { startDate, endDate } = req.query;
  const purchases = ReportService.getPurchasesReport({
    startDate: startDate as string | undefined,
    endDate: endDate as string | undefined,
  });

  res.json({ success: true, data: purchases });
});

// 4. Profit & Loss Statement (P&L)
reportsAdminRouter.get('/reports/profit', (req: Request, res: Response) => {
  const { startDate, endDate } = req.query;
  const profitReport = ReportService.getProfitLossStatement({
    startDate: startDate as string | undefined,
    endDate: endDate as string | undefined,
  });

  res.json({ success: true, data: profitReport });
});

// 5. CSV Export Endpoint
reportsAdminRouter.get('/reports/export/:type', (req: Request, res: Response) => {
  const type = req.params.type as 'sales' | 'purchases' | 'inventory' | 'expenses';

  if (!['sales', 'purchases', 'inventory', 'expenses'].includes(type)) {
    return res.status(400).json({ success: false, error: 'نوع التقرير غير مدعوم للتصدير' });
  }

  const csvContent = ReportService.generateCSV(type);
  const filename = `${type}-report-${new Date().toISOString().split('T')[0]}.csv`;

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(csvContent);
});
