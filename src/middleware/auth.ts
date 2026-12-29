import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { businesses, users } from '../db/schema.ts';

export interface DbUser {
  id: number;
  uid: string;
  businessId: number;
  branchId: number | null;
  name: string;
  email: string;
  phone: string;
  role: string;
  monthlyTarget: number;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  appUser?: DbUser;
}

const DEFAULT_OWNER_EMAILS = ['vakula.bommisetty@gmail.com'];

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUser> {
  const email = (decoded.email ?? '').toLowerCase();
  const displayName = decoded.name ?? (email ? email.split('@')[0] : 'Showroom User');

  // Check if user already exists
  const existing = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  if (existing.length > 0) {
    const row = existing[0];
    return {
      id: row.id,
      uid: row.uid,
      businessId: row.businessId,
      branchId: row.branchId,
      name: row.name,
      email: row.email,
      phone: row.phone,
      role: row.role,
      monthlyTarget: row.monthlyTarget,
      isActive: row.isActive,
    };
  }

  // Ensure default business exists
  let biz = await db.select().from(businesses).limit(1);
  if (biz.length === 0) {
    throw new Error('Business catalog not initialized yet. Please retry in a moment.');
  }
  const businessId = biz[0].id;

  // Assign owner role to the project owner email or first user if no owners exist yet
  const existingOwners = await db.select().from(users).where(eq(users.role, 'owner')).limit(1);
  const role =
    DEFAULT_OWNER_EMAILS.includes(email) || existingOwners.length === 0 ? 'owner' : 'customer';

  const inserted = await db
    .insert(users)
    .values({
      uid: decoded.uid,
      businessId,
      name: displayName,
      email: decoded.email ?? '',
      role,
      monthlyTarget: role === 'owner' ? 1500000 : 0,
      isActive: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email: decoded.email ?? '' },
    })
    .returning();

  const row = inserted[0];
  return {
    id: row.id,
    uid: row.uid,
    businessId: row.businessId,
    branchId: row.branchId,
    name: row.name,
    email: row.email,
    phone: row.phone,
    role: row.role,
    monthlyTarget: row.monthlyTarget,
    isActive: row.isActive,
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;
    req.appUser = await syncFirebaseUser(decoded);
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        req.firebaseUser = decoded;
        req.appUser = await syncFirebaseUser(decoded);
      } catch {
        // Ignore invalid optional token and continue as guest
      }
    }
  }
  next();
};

export const requireRoles = (...allowedRoles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.appUser) {
      res.status(401).json({ error: 'Please sign in to continue.' });
      return;
    }
    if (!allowedRoles.includes(req.appUser.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
};
