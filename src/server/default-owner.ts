import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { businesses, users } from '../db/schema.ts';
import type { db } from '../db/index.ts';
import { extendExpiry } from '../shared/plans.ts';

// Only a bcrypt hash is retained; the default password is never stored as plaintext.
export const DEFAULT_OWNER_EMAIL = 'admin@dukachap.co.ke';
export const DEFAULT_OWNER_PASSWORD_HASH = '$2b$12$nrpHsrWKJ/kYCGR68MDOxu/6RJvG01.noN/3EHxpFvY/oktDJWjFS';

export function defaultOwnerRecords(now = new Date()) {
  const businessId = randomUUID();
  return {
    business: {
      id: businessId, name: 'Duka Chap', phone: '', email: DEFAULT_OWNER_EMAIL,
      activePlan: 'PRO', planExpiresAt: extendExpiry(null, 1, now),
      isSuspended: false, createdAt: now, updatedAt: now,
    },
    user: {
      id: randomUUID(), businessId, email: DEFAULT_OWNER_EMAIL,
      name: 'Duka Chap Owner', role: 'OWNER', isActive: true,
      passwordHash: DEFAULT_OWNER_PASSWORD_HASH, createdAt: now, updatedAt: now,
    },
  };
}

export async function seedDefaultOwner(database: typeof db) {
  return database.transaction(async tx => {
    // Same email lock as paid onboarding: concurrent account creation cannot duplicate it.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${DEFAULT_OWNER_EMAIL}))`);
    const existing = await tx.execute(sql`SELECT id FROM users WHERE lower(email) = ${DEFAULT_OWNER_EMAIL} LIMIT 1`);
    if (existing.rows.length) return false;
    const records = defaultOwnerRecords();
    await tx.insert(businesses).values(records.business);
    await tx.insert(users).values(records.user);
    return true;
  });
}