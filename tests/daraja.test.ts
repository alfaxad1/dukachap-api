import assert from 'node:assert/strict';
import { buildStkPayload, formatPhone, validateConfigShape, shopCallbackUrls } from '../src/server/daraja.ts';
import { monthsCovered, extendExpiry, PLAN_PRICES } from '../src/shared/plans.ts';

const base = { passkey: 'pk', callbackUrl: 'https://x/api/pay/stk/123456' };
let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log('✓', name); };

test('till uses CustomerBuyGoodsOnline and PartyB = till number', () => {
  const p = buildStkPayload({ ...base, env: 'production', shortcodeType: 'till', shortcode: '127164', tillNumber: '131571' }, { amount: 99.2, phone: '0712345678' }, '20261107120000');
  assert.equal(p.TransactionType, 'CustomerBuyGoodsOnline');
  assert.equal(p.BusinessShortCode, '127164');
  assert.equal(p.PartyB, '131571');
  assert.equal(p.Amount, 100);
  assert.equal(p.PartyA, '254712345678');
});

test('paybill uses CustomerPayBillOnline and PartyB = shortcode', () => {
  const p = buildStkPayload({ ...base, env: 'production', shortcodeType: 'paybill', shortcode: '400200' }, { amount: 50, phone: '254112345678' });
  assert.equal(p.TransactionType, 'CustomerPayBillOnline');
  assert.equal(p.PartyB, '400200');
});

test('sandbox 174379 always uses CustomerPayBillOnline even if till', () => {
  const p = buildStkPayload({ ...base, env: 'sandbox', shortcodeType: 'till', shortcode: '174379', tillNumber: '174379' }, { amount: 1, phone: '0712345678' });
  assert.equal(p.TransactionType, 'CustomerPayBillOnline');
});

test('phone formats', () => {
  assert.equal(formatPhone('+254 712 345 678'), '254712345678');
  assert.equal(formatPhone('0112345678'), '254112345678');
  assert.equal(formatPhone('12345'), null);
});

test('till needs store number AND till number; paybill only shortcode', () => {
  assert.notEqual(validateConfigShape({ shortcodeType: 'till', shortcode: '127164', tillNumber: '' }), null);
  assert.equal(validateConfigShape({ shortcodeType: 'till', shortcode: '127164', tillNumber: '131571' }), null);
  assert.equal(validateConfigShape({ shortcodeType: 'paybill', shortcode: '400200' }), null);
});

test('C2B confirmation URL identifies the shop by /shop_number and avoids the word mpesa', () => {
  const u = shopCallbackUrls('483920');
  assert.ok(u.c2bConfirmation.endsWith('/api/pay/c2b/confirmation/483920'));
  assert.ok(!/mpesa|safaricom/i.test(u.c2bConfirmation + u.stk + u.c2bValidation));
});

test('package months and expiry', () => {
  assert.equal(PLAN_PRICES.PRO, 999);
  assert.equal(monthsCovered('PRO', 998), 0);
  assert.equal(monthsCovered('PRO', 2997), 3);
  const now = new Date('2026-11-07T00:00:00Z');
  assert.equal(extendExpiry('2026-01-01T00:00:00Z', 1, now), new Date('2026-12-07T00:00:00Z').toISOString());
  assert.equal(extendExpiry('2026-12-01T00:00:00Z', 1, now), new Date('2026-12-31T00:00:00Z').toISOString());
});

console.log(`\n${passed} tests passed`);
