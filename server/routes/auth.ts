import { Router, Request, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { db } from '../db/index.ts';
import {
  signToken,
  checkLoginRateLimit,
  recordFailedLogin,
  recordSuccessfulLogin,
  generateSecureId,
} from '../lib/auth.ts';
import { requireAuth } from '../middleware/auth.ts';

export const authRouter = Router();

const LoginSchema = z.object({
  username: z.string().min(3, 'اسم المستخدم يجب أن يكون 3 أحرف على الأقل').trim(),
  password: z.string().min(6, 'كلمة المرور يجب أن تكون 6 خانات على الأقل'),
});

// POST /api/auth/login
authRouter.post('/login', (req: Request, res: Response) => {
  const parseResult = LoginSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: parseResult.error.issues[0]?.message || 'بيانات الدخول غير مكتملة',
        details: parseResult.error.issues,
      },
    });
  }

  const { username, password } = parseResult.data;
  const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || 'unknown';
  const rateLimitKey = `${clientIp}:${username.toLowerCase()}`;

  // 1. Check rate limit / brute force protection
  const rateLimitStatus = checkLoginRateLimit(rateLimitKey);
  if (!rateLimitStatus.allowed) {
    return res.status(429).json({
      success: false,
      error: {
        code: 'TOO_MANY_ATTEMPTS',
        message: `تم قفل محاولات الدخول مؤقتاً لحماية الحساب. يرجى الانتظار ${rateLimitStatus.waitMinutes} دقيقة قبل المحاولة من جديد.`,
      },
    });
  }

  // 2. Fetch user from database
  const user = db.prepare(`
    SELECT id, username, email, password_hash, full_name, role, is_active
    FROM users
    WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)
  `).get(username, username) as {
    id: string;
    username: string;
    email: string;
    password_hash: string;
    full_name: string;
    role: 'ADMIN' | 'MANAGER' | 'STAFF';
    is_active: number;
  } | undefined;

  // 3. Verify user existence and password hash
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    const attempt = recordFailedLogin(rateLimitKey);
    const remainingMsg = attempt.locked
      ? 'تم تجاوز الحد الأقصى للمحاولات الخاطئة وتم قفل الحساب مؤقتاً لمدة 15 دقيقة.'
      : `اسم المستخدم أو كلمة المرور غير صحيحة. المحاولات المتبقية: ${attempt.remainingAttempts}`;

    // Audit log for failed attempt
    try {
      db.prepare(`
        INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details, ip_address)
        VALUES (?, ?, 'LOGIN_FAILED', 'USER', ?, ?, ?)
      `).run(
        generateSecureId('aud'),
        user ? user.id : null,
        user ? user.id : username,
        JSON.stringify({ reason: 'Invalid credentials', username }),
        clientIp
      );
    } catch {
      // Non-blocking audit error
    }

    return res.status(401).json({
      success: false,
      error: {
        code: 'INVALID_CREDENTIALS',
        message: remainingMsg,
      },
    });
  }

  // 4. Check if account is active
  if (user.is_active !== 1) {
    return res.status(403).json({
      success: false,
      error: {
        code: 'ACCOUNT_DISABLED',
        message: 'تم تعطيل هذا الحساب. يرجى التواصل مع الإدارة.',
      },
    });
  }

  // 5. Successful Login: Clear failed attempts, update last login timestamp
  recordSuccessfulLogin(rateLimitKey);
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso, user.id);

  // 6. Generate signed JWT token
  const tokenPayload = {
    userId: user.id,
    username: user.username,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
  };

  const token = signToken(tokenPayload);

  // 7. Audit log for successful login
  try {
    db.prepare(`
      INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details, ip_address)
      VALUES (?, ?, 'LOGIN_SUCCESS', 'USER', ?, ?, ?)
    `).run(
      generateSecureId('aud'),
      user.id,
      user.id,
      JSON.stringify({ role: user.role }),
      clientIp
    );
  } catch {
    // Non-blocking audit error
  }

  res.status(200).json({
    success: true,
    data: {
      token,
      user: tokenPayload,
    },
    message: `مرحباً بك مجدداً، ${user.full_name}`,
  });
});

// GET /api/auth/me (Protected route)
authRouter.get('/me', requireAuth, (req: Request, res: Response) => {
  const currentUser = req.user!;

  const user = db.prepare(`
    SELECT id, username, email, full_name, role, is_active, last_login_at, created_at
    FROM users
    WHERE id = ?
  `).get(currentUser.userId) as {
    id: string;
    username: string;
    email: string;
    full_name: string;
    role: string;
    is_active: number;
    last_login_at: string;
    created_at: string;
  };

  const settings = db.prepare('SELECT company_name, base_currency, exchange_rate_usd_to_syp FROM company_settings WHERE id = 1').get();

  res.status(200).json({
    success: true,
    data: {
      user,
      settings,
    },
  });
});

// POST /api/auth/logout (Protected route)
authRouter.post('/logout', requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || 'unknown';

  try {
    db.prepare(`
      INSERT INTO audit_logs (id, user_id, action, entity, entity_id, details, ip_address)
      VALUES (?, ?, 'LOGOUT', 'USER', ?, ?, ?)
    `).run(
      generateSecureId('aud'),
      user.userId,
      user.userId,
      JSON.stringify({ role: user.role }),
      clientIp
    );
  } catch {
    // Non-blocking
  }

  res.status(200).json({
    success: true,
    message: 'تم تسجيل الخروج بنجاح',
  });
});
