import assert from 'node:assert/strict';
import { recommendOtherBusiness } from '../src/shared/business-recommender.ts';
import { INDUSTRY_CATALOG } from '../src/shared/industry-catalog.ts';

assert.ok(INDUSTRY_CATALOG.length >= 35, 'The catalogue should contain a broad directory and Other fallback.');
assert.ok(INDUSTRY_CATALOG.some((item) => item.code === 'other'), 'Other must always be available.');

const micro = recommendOtherBusiness({ businessDescription:'We are a small mobile phone repair business. We repair devices and track spare parts and customer jobs.', employees:1, outlets:1, monthlyTransactions:100 });
assert.equal(micro.categoryCode, 'other');
assert.equal(micro.plans.length, 3);
assert.ok(micro.plans[0].monthlyKes >= 399 && micro.plans[0].monthlyKes <= 2000);
assert.ok(micro.detectedNeeds.includes('job-cards'));
assert.ok(micro.detectedNeeds.includes('parts-inventory'));
assert.equal(micro.recommendedPlan, 'CUSTOM_ESSENTIAL');

const large = recommendOtherBusiness({ businessDescription:'We operate a regional cold-chain delivery and warehouse distribution service with fleet dispatch, multiple depots, inventory and routes.', employees:80, outlets:8, monthlyTransactions:30000 });
assert.ok(large.plans[0].monthlyKes > micro.plans[0].monthlyKes);
assert.ok(large.detectedNeeds.includes('fleet-management'));
assert.ok(large.detectedNeeds.includes('multi-branch'));
assert.equal(large.recommendedPlan, 'CUSTOM_SCALE');
console.log('business_recommender.test.ts passed');
