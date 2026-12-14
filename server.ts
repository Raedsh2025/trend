import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { healthRouter } from './server/routes/health.ts';
import { publicRouter } from './server/routes/public.ts';
import { authRouter } from './server/routes/auth.ts';
import { productsAdminRouter } from './server/routes/admin/products.ts';
import { purchasesAdminRouter } from './server/routes/admin/purchases.ts';
import { salesAdminRouter } from './server/routes/admin/sales.ts';
import { paymentsAdminRouter } from './server/routes/admin/payments.ts';
import { expensesAdminRouter } from './server/routes/admin/expenses.ts';
import { reportsAdminRouter } from './server/routes/admin/reports.ts';
import { errorHandler } from './server/middleware/errorHandler.ts';
import { initializeDatabase } from './server/db/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

// Security & Parsing Middlewares
app.use(cors({
  origin: true,
  credentials: true,
}));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Health Check Endpoints (both root /health and /api/health)
app.use('/', healthRouter);
app.use('/api', healthRouter);

// Public Routes (No authentication required)
app.use('/api/public', publicRouter);

// Authentication Routes
app.use('/api/auth', authRouter);

// Admin Routes
app.use('/api/admin', productsAdminRouter);
app.use('/api/admin', purchasesAdminRouter);
app.use('/api/admin', salesAdminRouter);
app.use('/api/admin', paymentsAdminRouter);
app.use('/api/admin', expensesAdminRouter);
app.use('/api/admin', reportsAdminRouter);

// API Base Route placeholder
app.get('/api', (req, res) => {
  res.json({
    name: 'Mobile Wholesale ERP API',
    status: 'active',
    version: '1.0.0',
    documentation: '/api/docs',
  });
});

// Setup Vite or Static File Serving
async function startServer() {
  // Initialize Relational Database Schema & Seed
  initializeDatabase();

  if (!isProduction) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });

    // Vite middlewares handle assets and index.html serving
    app.use(vite.middlewares);
  } else {
    // Production static serving
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  // Centralized Error Handling Middleware (must be after routes)
  app.use(errorHandler);

 app.listen(PORT, '0.0.0.0', () => {
  console.log('\n======================================');
  console.log('🚀 Mobile Wholesale Platform Started');
  console.log('======================================');
  console.log(`🌐 Platform: http://localhost:${PORT}`);
  console.log(`🩺 Health:   http://localhost:${PORT}/health`);
  console.log(`🔌 API:      http://localhost:${PORT}/api`);
  console.log('======================================\n');
});
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
