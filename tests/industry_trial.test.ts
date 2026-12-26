import assert from 'node:assert/strict';
import { INDUSTRY_CATALOG, getIndustry, recommendPlan } from '../src/shared/industry-catalog.ts';
import { hasActiveSubscription, hasActiveTrial } from '../src/shared/subscription.ts';

assert.ok(INDUSTRY_CATALOG.length >= 12);
assert.equal(getIndustry('retail')?.plans[0].monthlyKes, 399);
assert.equal(getIndustry('supermarket')?.plans[2].monthlyKes, 14999);
assert.equal(recommendPlan('pharmacy', 1)?.monthlyKes, 3999);
const now = Date.now();
assert.equal(hasActiveTrial({ subscriptionStatus: 'TRIALING', trialExpiresAt: new Date(now + 1000) }, now), true);
assert.equal(hasActiveTrial({ subscriptionStatus: 'TRIALING', trialExpiresAt: new Date(now - 1000) }, now), false);
assert.equal(hasActiveSubscription({ activePlan: 'TRIAL', subscriptionStatus: 'TRIALING', trialExpiresAt: new Date(now + 1000) }, now), true);
assert.equal(hasActiveSubscription({ activePlan: 'STARTER', trialEndsAt: new Date(now + 1000).toISOString() }, now), true);
assert.equal(hasActiveSubscription({ activePlan: 'STARTER', trialEndsAt: new Date(now - 1000).toISOString() }, now), false);
console.log('Industry catalogue and trial access tests passed.');
