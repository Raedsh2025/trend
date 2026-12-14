import { Router, Request, Response } from 'express';

export const healthRouter = Router();

healthRouter.get('/health', (req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    service: 'Mobile Wholesale Management Platform API',
    version: '1.0.0',
    config: {
      baseCurrency: 'USD',
      supportedCurrencies: ['USD', 'SYP'],
      environment: process.env.NODE_ENV || 'development',
    },
  });
});
