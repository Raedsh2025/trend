import { Request, Response, NextFunction } from 'express';
import { verifyToken, TokenPayload } from '../lib/auth.ts';
import { db } from '../db/index.ts';

// Extend Express Request interface to include authenticated user
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'يجب تسجيل الدخول أولاً للوصول إلى هذه الصفحة',
      },
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = verifyToken(token);

    // Verify user still exists and is active in the database
    const user = db.prepare('SELECT id, is_active FROM users WHERE id = ?').get(decoded.userId) as { id: string; is_active: number } | undefined;

    if (!user || user.is_active !== 1) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'USER_INACTIVE_OR_NOT_FOUND',
          message: 'الحساب غير مفعّل أو تم إلغاؤه، يرجى مراجعة إدارة النظام',
        },
      });
    }

    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_OR_EXPIRED_TOKEN',
        message: 'جلسة الدخول منتهية أو غير صالحة، يرجى إعادة تسجيل الدخول',
      },
    });
  }
}

export function requireRole(...allowedRoles: Array<'ADMIN' | 'MANAGER' | 'STAFF'>) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'يجب تسجيل الدخول أولاً',
        },
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: 'ليس لديك الصلاحيات الكافية لتنفيذ هذا الإجراء',
        },
      });
    }

    next();
  };
}
