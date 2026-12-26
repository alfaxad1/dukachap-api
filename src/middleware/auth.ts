import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { businesses } from '../db/schema.ts';
import { eq } from 'drizzle-orm';
import { findUserById, findUserByFirebaseUid } from '../server/db-service.ts';
import { hasActiveSubscription, subscriptionPathAllowed } from '../shared/subscription.ts';

async function businessAccess(businessId: string, email: string, path: string, method: string) {
  const admins = (process.env.PLATFORM_ADMIN_EMAILS || '').split(',').map((x) => x.trim().toLowerCase());
  if (email && admins.includes(email.toLowerCase())) return null;
  const [business] = await db.select({ isSuspended: businesses.isSuspended, activePlan: businesses.activePlan, planExpiresAt: businesses.planExpiresAt, subscriptionStatus: businesses.subscriptionStatus, trialExpiresAt: businesses.trialExpiresAt, trialEndsAt: businesses.trialEndsAt }).from(businesses).where(eq(businesses.id, businessId)).limit(1);
  if (!business || business.isSuspended) return { status: 403, error: 'This shop has been suspended. Contact Duka Chap support.' };
  if (!hasActiveSubscription(business) && !subscriptionPathAllowed(path, method)) return { status: 402, error: 'Your subscription has expired. Renew to continue.', code: 'SUBSCRIPTION_REQUIRED' };
  return null;
}

const configuredJwtSecret = process.env.JWT_SECRET;
const isProduction = process.env.NODE_ENV === 'production';
const isBuild = process.env.npm_lifecycle_event === 'build' || process.argv.some((arg) => arg.includes('build'));
if (isProduction && !isBuild && (!configuredJwtSecret || configuredJwtSecret.length < 32)) {
  throw new Error('JWT_SECRET must be configured with at least 32 characters in production.');
}
// Development-only fallback. Production startup fails closed if the secret is absent/weak.
const JWT_SECRET = configuredJwtSecret || 'local-development-only-change-before-deploy-7c2f9b1a';

export interface AuthenticatedUser {
  userId: string;
  businessId: string;
  email: string;
  name: string;
  role: 'OWNER' | 'MANAGER' | 'CASHIER';
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export function generateJwtToken(user: AuthenticatedUser): string {
  return jwt.sign(
    {
      userId: user.userId,
      businessId: user.businessId,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// ---------------------------------------------------------------------------
// Rate Limiter for Authentication Endpoints
// ---------------------------------------------------------------------------
interface RateRecord {
  count: number;
  resetAt: number;
}

const rateLimitMap = new Map<string, RateRecord>();

export function rateLimitAuth(limit = 15, windowSeconds = 60) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
    const now = Date.now();
    const record = rateLimitMap.get(ip);

    if (!record || now > record.resetAt) {
      rateLimitMap.set(ip, { count: 1, resetAt: now + windowSeconds * 1000 });
      return next();
    }

    record.count++;
    if (record.count > limit) {
      const waitSec = Math.ceil((record.resetAt - now) / 1000);
      res.setHeader('Retry-After', waitSec);
      return res.status(429).json({
        error: 'Too many authentication attempts. Please slow down.',
        retryAfter: waitSec,
      });
    }

    next();
  };
}

// ---------------------------------------------------------------------------
// Require Authentication Middleware
// ---------------------------------------------------------------------------
export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized: Authentication token is missing' });
  }

  const token = authHeader.split('Bearer ')[1].trim();
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized: Token is empty' });
  }

  // 1. Try Duka Chapchap JWT first
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthenticatedUser;
    // Verify user still exists and is active in database
    const dbUser = await findUserById(decoded.userId);
    if (!dbUser || !dbUser.isActive) {
      return res.status(401).json({ error: 'Unauthorized: User account not found or deactivated' });
    }

    const blocked = await businessAccess(dbUser.businessId, dbUser.email, req.path, req.method);
    if (blocked) return res.status(blocked.status).json(blocked);
    // Server-enforced role and business identity
    req.user = {
      userId: dbUser.id,
      businessId: dbUser.businessId,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role as any,
    };
    return next();
  } catch (jwtErr) {
    // 2. If JWT verification failed, attempt Firebase Admin ID Token verification
    try {
      const decodedFirebase = await adminAuth.verifyIdToken(token);
      let dbUser = await findUserByFirebaseUid(decodedFirebase.uid);
      if (!dbUser && decodedFirebase.email) {
        // Fallback match by email
        const { findUserByEmail } = await import('../server/db-service.ts');
        dbUser = await findUserByEmail(decodedFirebase.email);
      }

      if (!dbUser || !dbUser.isActive || !decodedFirebase.email_verified) {
        return res.status(403).json({
          error: 'Forbidden: Firebase user is not associated with an authorized business.',
        });
      }

      const blocked = await businessAccess(dbUser.businessId, dbUser.email, req.path, req.method);
      if (blocked) return res.status(blocked.status).json(blocked);
      req.user = {
        userId: dbUser.id,
        businessId: dbUser.businessId,
        email: dbUser.email,
        name: dbUser.name,
        role: dbUser.role as any,
      };
      return next();
    } catch (firebaseErr) {
      return res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
    }
  }
};

// ---------------------------------------------------------------------------
// Role-Based Authorization Guard
// ---------------------------------------------------------------------------
export function requireRole(allowedRoles: ('OWNER' | 'MANAGER' | 'CASHIER')[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: Access denied. Required role: [${allowedRoles.join(', ')}], current role: ${req.user.role}`,
      });
    }

    next();
  };
}
