import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { defaultOwnerRecords } from '../src/server/default-owner.ts';
import { hasActiveSubscription } from '../src/shared/subscription.ts';

const now = new Date('2026-11-07T19:30:00Z');
const { business, user } = defaultOwnerRecords(now);
assert.equal(user.email, 'admin@dukachap.co.ke');
assert.equal(await bcrypt.compare('admin123', user.passwordHash), true);
assert.equal(await bcrypt.compare('incorrect-password', user.passwordHash), false);
assert.equal(user.role, 'OWNER');
assert.equal(user.isActive, true);
assert.equal(user.businessId, business.id);
assert.equal(hasActiveSubscription(business, now.getTime()), true);
assert.equal(business.planExpiresAt, '2026-12-07T19:30:00.000Z');
assert.equal(hasActiveSubscription(business, Date.parse(business.planExpiresAt)), false);
console.log('default owner tests passed');