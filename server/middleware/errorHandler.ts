import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
  details?: unknown;
}

export function errorHandler(
  err: AppError,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
) {
  const statusCode = err.statusCode || (err instanceof ZodError ? 400 : 500);

  // Structured response for API consumers
  const response = {
    success: false,
    error: {
      message: err.message || 'حدث خطأ غير متوقع في الخادم',
      code: err.code || (err instanceof ZodError ? 'VALIDATION_ERROR' : 'INTERNAL_SERVER_ERROR'),
      details: err instanceof ZodError ? err.issues : err.details,
    },
    timestamp: new Date().toISOString(),
    path: req.originalUrl,
  };

  if (statusCode >= 500) {
    console.error(`[Error ${statusCode}] ${req.method} ${req.originalUrl}:`, err);
  }

  res.status(statusCode).json(response);
}
