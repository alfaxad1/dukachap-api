// M-Pesa (Daraja) routes:
//  - Public Safaricom callbacks (shop STK/C2B by /:shopNumber, platform STK/C2B)
//  - Shop setup, STK push, C2B unassigned payments (multi-tenant)
//  - Platform subscription billing (STK + C2B claim)
//  - Platform admin dashboard
import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { and, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { businesses, users, mpesaTransactions, mpesaConfigs, subscriptionPayments, auditLogs } from '../db/schema.ts';
import { AuthRequest, requireRole } from '../middleware/auth.ts';
import {
  DarajaConfig, formatPhone, validateConfigShape, stkPush, stkQuery, registerC2bUrls, getAccessToken,
  parseStkCallback, shopCallbackUrls, platformCallbackUrls, platformConfig,
} from './daraja.ts';
import { encryptSecret, decryptSecret } from './secret-box.ts';
import { PLAN_PRICES, isBillablePlan, extendExpiry } from '../shared/plans.ts';

const uid = () => crypto.randomUUID();
const ACK = { ResultCode: 0, ResultDesc: 'Accepted' };

// Optional: restrict callbacks to Safaricom IPs (comma-separated in MPESA_ALLOWED_IPS).
function callbackIpAllowed(req: Request) {
  const list = (process.env.MPESA_ALLOWED_IPS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!list.length) return process.env.NODE_ENV !== 'production';
  // Do not trust caller-supplied forwarding headers. Configure the ingress allowlist explicitly.
  const ip = String(req.socket.remoteAddress || '').replace('::ffff:', '');
  return list.includes(ip);
}

export function isPlatformAdminEmail(email?: string | null) {
  const admins = (process.env.PLATFORM_ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return !!email && admins.includes(email.toLowerCase());
}

async function audit(req: AuthRequest, businessId: string, action: string, entityType: string, entityId: string | null, details: any) {
  try {
    await db.insert(auditLogs).values({
      id: uid(), businessId, userId: req.user?.userId, userName: req.user?.name, userRole: req.user?.role,
      action, entityType, entityId, details, ipAddress: req.ip,
    });
  } catch (e) { console.error('audit failed', e); }
}

async function loadShopConfig(businessId: string) {
  const rows = await db.select().from(mpesaConfigs).where(eq(mpesaConfigs.businessId, businessId)).limit(1);
  return rows[0] || null;
}

function toDarajaConfig(row: typeof mpesaConfigs.$inferSelect): DarajaConfig {
  if (!row.consumerKeyEnc || !row.consumerSecretEnc || !row.passkeyEnc) {
    throw new Error('M-Pesa credentials are incomplete. Finish M-Pesa setup first.');
  }
  return {
    env: row.environment === 'production' ? 'production' : 'sandbox',
    shortcodeType: row.shortcodeType === 'paybill' ? 'paybill' : 'till',
    shortcode: row.shortcode,
    tillNumber: row.tillNumber,
    consumerKey: decryptSecret(row.consumerKeyEnc),
    consumerSecret: decryptSecret(row.consumerSecretEnc),
    passkey: decryptSecret(row.passkeyEnc),
    callbackUrl: shopCallbackUrls(row.shopNumber).stk,
  };
}

function publicConfig(row: typeof mpesaConfigs.$inferSelect | null) {
  if (!row) return null;
  return {
    shopNumber: row.shopNumber,
    environment: row.environment,
    shortcodeType: row.shortcodeType,
    shortcode: row.shortcode,
    tillNumber: row.tillNumber,
    isActive: row.isActive,
    hasConsumerKey: !!row.consumerKeyEnc,
    hasConsumerSecret: !!row.consumerSecretEnc,
    hasPasskey: !!row.passkeyEnc,
    c2bRegisteredAt: row.c2bRegisteredAt,
    callbackUrls: shopCallbackUrls(row.shopNumber),
  };
}

async function newShopNumber(): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const n = String(100000 + crypto.randomInt(900000));
    const exists = await db.select({ id: mpesaConfigs.id }).from(mpesaConfigs).where(eq(mpesaConfigs.shopNumber, n)).limit(1);
    if (!exists.length) return n;
  }
  throw new Error('Could not allocate a shop number');
}

type BusinessPlanInfo = { code: string; name: string; monthlyKes: number };
function resolveBusinessPlan(business: { configuration?: Record<string, unknown> | null }, planCode: string): BusinessPlanInfo | null {
  if (isBillablePlan(planCode)) return { code: planCode, name: planCode, monthlyKes: PLAN_PRICES[planCode] };
  if (!/^CUSTOM_(ESSENTIAL|GROWTH|SCALE)$/.test(planCode)) return null;
  const customBusiness = (business.configuration as any)?.customBusiness;
  const plan = Array.isArray(customBusiness?.plans) ? customBusiness.plans.find((item: any) => item?.code === planCode) : null;
  const monthlyKes = Number(plan?.monthlyKes);
  if (!plan || !Number.isFinite(monthlyKes) || monthlyKes < 399 || monthlyKes > 1000000) return null;
  return { code: planCode, name: String(plan.name || planCode).slice(0, 80), monthlyKes: Math.ceil(monthlyKes) };
}

async function isPlanAvailableForBusiness(businessId: string, planCode: string) {
  if (isBillablePlan(planCode)) return true;
  const [business] = await db.select({ configuration: businesses.configuration }).from(businesses).where(eq(businesses.id, businessId)).limit(1);
  return !!business && !!resolveBusinessPlan(business, planCode);
}

async function applySubscription(paymentId: string, businessId: string, plan: string, amount: number, appliedBy: string) {
  return db.transaction(async (tx) => {
    const [payment] = await tx.select().from(subscriptionPayments).where(eq(subscriptionPayments.id, paymentId)).for('update');
    if (!payment || !['PENDING', 'SUCCESS'].includes(payment.status)) throw new Error('Payment already applied or not confirmed.');
    const [biz] = await tx.select().from(businesses).where(eq(businesses.id, businessId)).for('update');
    if (!biz) throw new Error('Shop not found');
    const planInfo = resolveBusinessPlan(biz, plan);
    if (!planInfo) throw new Error('This subscription package is not available for this business. Refresh your packages and try again.');
    const months = Math.floor(Number(amount) / planInfo.monthlyKes);
    if (!Number.isFinite(months) || months < 1) throw new Error(`Amount KES ${amount} does not cover one month of ${planInfo.name} (KES ${planInfo.monthlyKes}).`);
    const planExpiresAt = extendExpiry(biz.activePlan === plan ? biz.planExpiresAt : null, months);
    const oldConfig = (biz.configuration || {}) as Record<string, unknown>;
    await tx.update(businesses).set({
      activePlan: plan, planExpiresAt, subscriptionStatus: 'ACTIVE',
      configuration: { ...oldConfig, selectedSubscription: { code: plan, name: planInfo.name, monthlyKes: planInfo.monthlyKes, activatedAt: new Date().toISOString() } },
      updatedAt: new Date()
    }).where(eq(businesses.id, businessId));
    await tx.update(subscriptionPayments)
      .set({ businessId, plan, months, status: 'APPLIED', appliedAt: new Date(), appliedBy })
      .where(eq(subscriptionPayments.id, paymentId));
    return { plan, months, planExpiresAt, monthlyKes: planInfo.monthlyKes };
  });
}

// ===========================================================================
// PUBLIC CALLBACKS (no auth; Safaricom calls these)
// ===========================================================================
export const mpesaPublicRouter = Router();

mpesaPublicRouter.use('/pay', (req, res, next) => {
  if (!callbackIpAllowed(req)) return res.status(403).json({ ResultCode: 1, ResultDesc: 'Rejected' });
  next();
});

// Shop STK callback
mpesaPublicRouter.post('/pay/stk/:shopNumber', async (req: Request, res: Response) => {
  try {
    const cb = parseStkCallback(req.body);
    const [cfg] = await db.select().from(mpesaConfigs).where(eq(mpesaConfigs.shopNumber, req.params.shopNumber)).limit(1);
    if (cb && cfg) {
      const [tx] = await db.select().from(mpesaTransactions).where(and(
        eq(mpesaTransactions.businessId, cfg.businessId),
        eq(mpesaTransactions.checkoutRequestId, cb.checkoutRequestId),
      )).limit(1);
      if (tx && tx.status === 'PENDING') {
        const ok = cb.resultCode === 0 && cb.amount != null && cb.amount >= Number(tx.amount);
        await db.update(mpesaTransactions).set({
          status: ok ? 'SUCCESS' : 'FAILED',
          isVerified: ok,
          receiptNo: cb.receiptNo || tx.receiptNo,
          rawCallback: req.body,
        }).where(eq(mpesaTransactions.id, tx.id));
      }
    }
  } catch (e) { console.error('STK callback error', e); }
  res.json(ACK);
});

// Shop C2B validation — accept if the shop exists and is active.
mpesaPublicRouter.post('/pay/c2b/validation/:shopNumber', async (req: Request, res: Response) => {
  const [cfg] = await db.select().from(mpesaConfigs).where(eq(mpesaConfigs.shopNumber, req.params.shopNumber)).limit(1).catch(() => []);
  if (!cfg || !cfg.isActive) return res.json({ ResultCode: 'C2B00012', ResultDesc: 'Rejected' });
  res.json({ ResultCode: '0', ResultDesc: 'Accepted' });
});

// Shop C2B confirmation — record as an unassigned payment for the cashier to pick.
mpesaPublicRouter.post('/pay/c2b/confirmation/:shopNumber', async (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    const [cfg] = await db.select().from(mpesaConfigs).where(eq(mpesaConfigs.shopNumber, req.params.shopNumber)).limit(1);
    if (cfg && b.TransID) {
      const receipt = String(b.TransID);
      const dup = await db.select({ id: mpesaTransactions.id }).from(mpesaTransactions)
        .where(and(eq(mpesaTransactions.businessId, cfg.businessId), eq(mpesaTransactions.receiptNo, receipt))).limit(1);
      if (!dup.length) {
        const name = [b.FirstName, b.MiddleName, b.LastName].filter(Boolean).join(' ').trim();
        await db.insert(mpesaTransactions).values({
          id: uid(),
          businessId: cfg.businessId,
          receiptNo: receipt,
          phoneNumber: String(b.MSISDN || ''),
          amount: String(Number(b.TransAmount || 0).toFixed(2)),
          status: 'SUCCESS',
          isVerified: true,
          accountReference: String(b.BillRefNumber || ''),
          billRefNumber: String(b.BillRefNumber || ''),
          transactionDate: String(b.TransTime || new Date().toISOString()),
          type: cfg.shortcodeType === 'paybill' ? 'C2B_PAYBILL' : 'C2B_TILL',
          customerName: name || null,
          rawCallback: b,
        });
      }
    }
  } catch (e) { console.error('C2B confirmation error', e); }
  res.json(ACK);
});

// Platform STK callback (subscription purchases)
mpesaPublicRouter.post('/pay/platform/stk', async (req: Request, res: Response) => {
  try {
    const cb = parseStkCallback(req.body);
    if (cb) {
      const [p] = await db.select().from(subscriptionPayments).where(eq(subscriptionPayments.checkoutRequestId, cb.checkoutRequestId)).limit(1);
      if (p && p.status === 'PENDING') {
        if (cb.resultCode === 0 && cb.amount != null && cb.amount >= Number(p.amount) && !p.businessId && isBillablePlan(p.plan)) {
          // Paid onboarding: confirmed, but only usable by the checkout token that owns it.
          await db.update(subscriptionPayments).set({ status: 'SUCCESS', receiptNo: cb.receiptNo, resultDesc: cb.resultDesc, rawCallback: req.body })
            .where(eq(subscriptionPayments.id, p.id));
        } else if (cb.resultCode === 0 && cb.amount != null && cb.amount >= Number(p.amount) && p.businessId && typeof p.plan === 'string') {
          await applySubscription(p.id, p.businessId, p.plan, cb.amount, 'STK_CALLBACK');
          await db.update(subscriptionPayments).set({ receiptNo: cb.receiptNo, resultDesc: cb.resultDesc, rawCallback: req.body }).where(eq(subscriptionPayments.id, p.id));
        } else {
          await db.update(subscriptionPayments).set({ status: 'FAILED', resultDesc: cb.resultDesc, rawCallback: req.body })
            .where(eq(subscriptionPayments.id, p.id));
        }
      }
    }
  } catch (e) { console.error('Platform STK callback error', e); }
  res.json(ACK);
});

mpesaPublicRouter.post('/pay/platform/c2b/validation', (_req, res) => res.json({ ResultCode: '0', ResultDesc: 'Accepted' }));

// Platform C2B confirmation — stored unassigned; the shop owner claims it with the receipt code.
mpesaPublicRouter.post('/pay/platform/c2b/confirmation', async (req: Request, res: Response) => {
  try {
    const b = req.body || {};
    if (b.TransID) {
      const name = [b.FirstName, b.MiddleName, b.LastName].filter(Boolean).join(' ').trim();
      await db.insert(subscriptionPayments).values({
        id: uid(),
        amount: String(Number(b.TransAmount || 0).toFixed(2)),
        method: 'C2B',
        phone: String(b.MSISDN || ''),
        payerName: name || null,
        receiptNo: String(b.TransID),
        billRefNumber: String(b.BillRefNumber || ''),
        status: 'UNASSIGNED',
        rawCallback: b,
      }).onConflictDoNothing();
    }
  } catch (e) { console.error('Platform C2B error', e); }
  res.json(ACK);
});

// ===========================================================================
// PROTECTED (mounted after requireAuth)
// ===========================================================================
export const mpesaProtectedRouter = Router();

// ---------- Shop M-Pesa setup ----------
mpesaProtectedRouter.get('/mpesa/config', requireRole(['OWNER', 'MANAGER']), async (req: AuthRequest, res) => {
  res.json(publicConfig(await loadShopConfig(req.user!.businessId)));
});

mpesaProtectedRouter.put('/mpesa/config', requireRole(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const b = req.body || {};
    const shortcodeType = b.shortcodeType === 'paybill' ? 'paybill' : 'till';
    const shape = {
      shortcodeType,
      shortcode: String(b.shortcode || '').trim(),
      tillNumber: shortcodeType === 'till' ? String(b.tillNumber || '').trim() : null,
    };
    const err = validateConfigShape(shape);
    if (err) return res.status(400).json({ error: err });
    const environment = b.environment === 'production' ? 'production' : 'sandbox';
    const existing = await loadShopConfig(req.user!.businessId);
    const secret = (v: unknown, prev: string | null | undefined) => {
      const s = typeof v === 'string' ? v.trim() : '';
      return s ? encryptSecret(s) : prev || null;
    };
    const values = {
      environment,
      shortcodeType,
      shortcode: shape.shortcode,
      tillNumber: shape.tillNumber,
      consumerKeyEnc: secret(b.consumerKey, existing?.consumerKeyEnc),
      consumerSecretEnc: secret(b.consumerSecret, existing?.consumerSecretEnc),
      passkeyEnc: secret(b.passkey, existing?.passkeyEnc),
      isActive: b.isActive !== false,
      updatedAt: new Date(),
    };
    if (!values.consumerKeyEnc || !values.consumerSecretEnc || !values.passkeyEnc) {
      return res.status(400).json({ error: 'Consumer key, consumer secret and passkey are all required.' });
    }
    // Changing shortcode means C2B URLs must be registered again.
    const shortcodeChanged = existing && (existing.shortcode !== values.shortcode || existing.environment !== environment);
    if (existing) {
      await db.update(mpesaConfigs).set({ ...values, ...(shortcodeChanged ? { c2bRegisteredAt: null } : {}) })
        .where(eq(mpesaConfigs.id, existing.id));
    } else {
      await db.insert(mpesaConfigs).values({ id: uid(), businessId: req.user!.businessId, shopNumber: await newShopNumber(), ...values });
    }
    // Keep the receipt/till display fields on the business in sync.
    await db.update(businesses).set(shortcodeType === 'till'
      ? { tillNumber: shape.tillNumber!, preferredPaymentMethod: 'MPESA_TILL' }
      : { paybillNumber: shape.shortcode, preferredPaymentMethod: 'MPESA_PAYBILL' })
      .where(eq(businesses.id, req.user!.businessId));
    await audit(req, req.user!.businessId, 'MPESA_CONFIG_UPDATE', 'mpesa_config', null, { environment, shortcodeType, shortcode: shape.shortcode });
    res.json(publicConfig(await loadShopConfig(req.user!.businessId)));
  } catch (e: any) {
    res.status(500).json({ error: e.message || 'Failed to save M-Pesa settings' });
  }
});

mpesaProtectedRouter.post('/mpesa/config/test', requireRole(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const row = await loadShopConfig(req.user!.businessId);
    if (!row) return res.status(400).json({ error: 'Save your M-Pesa settings first.' });
    await getAccessToken(toDarajaConfig(row));
    res.json({ ok: true, message: 'Credentials accepted by Safaricom.' });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

mpesaProtectedRouter.post('/mpesa/config/register-c2b', requireRole(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const row = await loadShopConfig(req.user!.businessId);
    if (!row) return res.status(400).json({ error: 'Save your M-Pesa settings first.' });
    const urls = shopCallbackUrls(row.shopNumber);
    const result = await registerC2bUrls(toDarajaConfig(row), urls.c2bConfirmation, urls.c2bValidation);
    await db.update(mpesaConfigs).set({ c2bRegisteredAt: new Date(), c2bRegisterResponse: result }).where(eq(mpesaConfigs.id, row.id));
    await audit(req, row.businessId, 'MPESA_C2B_REGISTER', 'mpesa_config', row.id, result);
    res.json({ ok: true, result, urls });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

// ---------- Shop STK push (cashier prompts customer) ----------
mpesaProtectedRouter.post('/mpesa/stkpush', async (req: AuthRequest, res) => {
  try {
    const { phoneNumber, amount, accountReference, customerName } = req.body || {};
    const phone = formatPhone(phoneNumber);
    const amt = Math.ceil(Number(amount));
    if (!phone) return res.status(400).json({ error: 'Enter a valid Safaricom number (07XX / 01XX / 254...).' });
    if (!Number.isFinite(amt) || amt < 1) return res.status(400).json({ error: 'Amount must be at least KES 1.' });
    const row = await loadShopConfig(req.user!.businessId);
    if (!row || !row.isActive) return res.status(400).json({ error: 'M-Pesa is not set up for this shop. Ask the owner to complete M-Pesa setup.' });
    const r = await stkPush(toDarajaConfig(row), { amount: amt, phone, accountReference: accountReference || 'Sale', transactionDesc: 'Payment' });
    const id = uid();
    await db.insert(mpesaTransactions).values({
      id, businessId: req.user!.businessId, checkoutRequestId: r.checkoutRequestId, merchantRequestId: r.merchantRequestId,
      receiptNo: '', phoneNumber: phone, amount: String(amt.toFixed(2)), status: 'PENDING',
      accountReference: accountReference || 'Sale', transactionDate: new Date().toISOString(),
      type: 'STK_PUSH', customerName: customerName || null,
    });
    const [tx] = await db.select().from(mpesaTransactions).where(eq(mpesaTransactions.id, id));
    res.json(mapTx(tx));
  } catch (e: any) {
    res.status(502).json({ error: e.message || 'STK push failed' });
  }
});

// Poll STK status; falls back to STK Query if the callback is late.
mpesaProtectedRouter.get('/mpesa/stk/:checkoutRequestId', async (req: AuthRequest, res) => {
  try {
    const [tx] = await db.select().from(mpesaTransactions).where(and(
      eq(mpesaTransactions.businessId, req.user!.businessId),
      eq(mpesaTransactions.checkoutRequestId, req.params.checkoutRequestId),
    )).limit(1);
    if (!tx) return res.status(404).json({ error: 'Not found' });
    if (tx.status === 'PENDING' && Date.now() - new Date(tx.createdAt).getTime() > 25_000) {
      const row = await loadShopConfig(req.user!.businessId);
      if (row) {
        try {
          const q = await stkQuery(toDarajaConfig(row), tx.checkoutRequestId!);
          if (q.ResultCode !== undefined && String(q.ResultCode) !== '0') {
            await db.update(mpesaTransactions).set({ status: 'FAILED' }).where(eq(mpesaTransactions.id, tx.id));
            tx.status = 'FAILED';
          }
          // Success via query has no receipt number; wait for the callback to mark SUCCESS.
        } catch { /* still processing */ }
      }
    }
    res.json(mapTx(tx));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// ---------- C2B unassigned payments (cashier picks one to complete a sale) ----------
mpesaProtectedRouter.get('/mpesa/c2b/unassigned', async (req: AuthRequest, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const conds = [
      eq(mpesaTransactions.businessId, req.user!.businessId),
      inArray(mpesaTransactions.type, ['C2B_TILL', 'C2B_PAYBILL']),
      eq(mpesaTransactions.status, 'SUCCESS'),
      isNull(mpesaTransactions.matchedSaleId),
    ];
    if (q) {
      const like = `%${q.replace(/[%_]/g, '')}%`;
      conds.push(or(
        ilike(mpesaTransactions.receiptNo, like),
        ilike(mpesaTransactions.phoneNumber, like),
        ilike(mpesaTransactions.customerName, like),
        ilike(mpesaTransactions.billRefNumber, like),
        sql`${mpesaTransactions.amount}::text ILIKE ${like}`,
      )!);
    }
    const rows = await db.select().from(mpesaTransactions).where(and(...conds)).orderBy(desc(mpesaTransactions.createdAt)).limit(100);
    res.json(rows.map(mapTx));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Atomically link a confirmed M-Pesa payment (C2B or STK) to a sale. Fails if already used.
mpesaProtectedRouter.post('/mpesa/transactions/:id/assign', async (req: AuthRequest, res) => {
  const saleId = String(req.body?.saleId || '');
  if (!saleId) return res.status(400).json({ error: 'saleId is required' });
  const updated = await db.update(mpesaTransactions)
    .set({ matchedSaleId: saleId, claimedBy: req.user!.userId, claimedAt: new Date() })
    .where(and(
      eq(mpesaTransactions.id, req.params.id),
      eq(mpesaTransactions.businessId, req.user!.businessId),
      eq(mpesaTransactions.status, 'SUCCESS'),
      isNull(mpesaTransactions.matchedSaleId),
    ))
    .returning();
  if (!updated.length) return res.status(409).json({ error: 'This payment was already used for another sale or is not confirmed.' });
  res.json(mapTx(updated[0]));
});

function mapTx(t: typeof mpesaTransactions.$inferSelect) {
  return {
    id: t.id, checkoutRequestId: t.checkoutRequestId, merchantRequestId: t.merchantRequestId, receiptNo: t.receiptNo,
    phoneNumber: t.phoneNumber, amount: Number(t.amount), status: t.status, accountReference: t.accountReference,
    transactionDate: t.transactionDate, type: t.type, customerName: t.customerName, matchedSaleId: t.matchedSaleId,
    createdAt: t.createdAt,
  };
}

// ---------- Platform subscription billing ----------
mpesaProtectedRouter.get('/billing/info', async (req: AuthRequest, res) => {
  const pc = platformConfig();
  const shop = await loadShopConfig(req.user!.businessId);
  const [business] = await db.select({ configuration: businesses.configuration }).from(businesses).where(eq(businesses.id, req.user!.businessId)).limit(1);
  const savedPlans = (business?.configuration as any)?.customBusiness?.plans;
  const customPlans = (Array.isArray(savedPlans) ? savedPlans : []).filter((plan: any) => /^CUSTOM_(ESSENTIAL|GROWTH|SCALE)$/.test(String(plan?.code)) && Number.isFinite(Number(plan?.monthlyKes)));
  const customPrices = Object.fromEntries(customPlans.map((plan: any) => [plan.code, Number(plan.monthlyKes)]));
  res.json({
    prices: PLAN_PRICES,
    customPlans,
    customPrices,
    stkAvailable: !!pc,
    payTo: pc ? { type: pc.shortcodeType, number: pc.shortcodeType === 'till' ? pc.tillNumber : pc.shortcode } :
      process.env.PLATFORM_MPESA_TILL_NUMBER ? { type: 'till', number: process.env.PLATFORM_MPESA_TILL_NUMBER } : null,
    accountReference: shop?.shopNumber || req.user!.businessId.slice(0, 12),
  });
});

mpesaProtectedRouter.post('/billing/stk', requireRole(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const { plan, months: m, phone } = req.body || {};
    const planCode = String(plan || '');
    const [business] = await db.select({ configuration: businesses.configuration }).from(businesses).where(eq(businesses.id, req.user!.businessId)).limit(1);
    const planInfo = business ? resolveBusinessPlan(business, planCode) : null;
    if (!planInfo) return res.status(400).json({ error: 'Choose a valid package available to your business.' });
    const months = Math.max(1, Math.min(12, Math.floor(Number(m) || 1)));
    const formatted = formatPhone(phone);
    if (!formatted) return res.status(400).json({ error: 'Enter a valid Safaricom number.' });
    const pc = platformConfig();
    if (!pc) return res.status(503).json({ error: 'Package payments via STK are not configured yet. Pay via Till instead.' });
    const amount = planInfo.monthlyKes * months;
    const r = await stkPush(pc, { amount, phone: formatted, accountReference: `DUKA-${planCode}`.slice(0, 12), transactionDesc: 'Subscription' });
    const id = uid();
    await db.insert(subscriptionPayments).values({
      id, businessId: req.user!.businessId, plan: planCode, months, amount: String(amount.toFixed(2)), method: 'STK', phone: formatted,
      checkoutRequestId: r.checkoutRequestId, merchantRequestId: r.merchantRequestId, status: 'PENDING',
    });
    res.json({ id, status: 'PENDING', amount });
  } catch (e: any) {
    res.status(502).json({ error: e.message || 'Could not send payment prompt' });
  }
});

mpesaProtectedRouter.get('/billing/payments/:id', async (req: AuthRequest, res) => {
  const [p] = await db.select().from(subscriptionPayments)
    .where(and(eq(subscriptionPayments.id, req.params.id), eq(subscriptionPayments.businessId, req.user!.businessId))).limit(1);
  if (!p) return res.status(404).json({ error: 'Not found' });
  if (p.status === 'PENDING' && Date.now() - new Date(p.createdAt).getTime() > 25_000) {
    const pc = platformConfig();
    if (pc && p.checkoutRequestId) {
      try {
        const q = await stkQuery(pc, p.checkoutRequestId);
        if (q.ResultCode !== undefined && String(q.ResultCode) !== '0') {
          await db.update(subscriptionPayments).set({ status: 'FAILED', resultDesc: q.ResultDesc }).where(eq(subscriptionPayments.id, p.id));
          p.status = 'FAILED'; p.resultDesc = q.ResultDesc;
        }
      } catch { /* still processing */ }
    }
  }
  const [biz] = await db.select({ activePlan: businesses.activePlan, planExpiresAt: businesses.planExpiresAt }).from(businesses)
    .where(eq(businesses.id, req.user!.businessId));
  res.json({ id: p.id, status: p.status, resultDesc: p.resultDesc, receiptNo: p.receiptNo, business: biz });
});

// Shop owner paid the platform till directly (C2B); claim it with the M-Pesa code.
mpesaProtectedRouter.post('/billing/claim-c2b', requireRole(['OWNER']), async (req: AuthRequest, res) => {
  try {
    const receiptNo = String(req.body?.receiptNo || '').trim().toUpperCase();
    const plan = String(req.body?.plan || '');
    if (!(await isPlanAvailableForBusiness(req.user!.businessId, plan))) return res.status(400).json({ error: 'Choose a valid package available to your business.' });
    if (!/^[A-Z0-9]{8,12}$/.test(receiptNo)) return res.status(400).json({ error: 'Enter the M-Pesa code from your SMS, e.g. TLD892KL92.' });
    // Atomically take ownership of the unassigned payment.
    const claimed = await db.update(subscriptionPayments)
      .set({ businessId: req.user!.businessId, plan, status: 'SUCCESS' })
      .where(and(eq(subscriptionPayments.receiptNo, receiptNo), eq(subscriptionPayments.status, 'UNASSIGNED'), isNull(subscriptionPayments.businessId)))
      .returning();
    if (!claimed.length) {
      return res.status(404).json({ error: 'We have not received that payment yet, or it was already used. Wait a minute and try again.' });
    }
    const p = claimed[0];
    try {
      const result = await applySubscription(p.id, req.user!.businessId, plan, Number(p.amount), req.user!.userId);
      await audit(req, req.user!.businessId, 'SUBSCRIPTION_C2B_CLAIM', 'subscription_payment', p.id, { receiptNo, ...result });
      res.json({ ok: true, ...result });
    } catch (err: any) {
      // Amount too small for the chosen plan: release so it can be claimed for a cheaper plan / handled by admin.
      await db.update(subscriptionPayments).set({ businessId: null, plan: null, status: 'UNASSIGNED' }).where(eq(subscriptionPayments.id, p.id));
      res.status(400).json({ error: err.message });
    }
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

mpesaProtectedRouter.get('/billing/history', requireRole(['OWNER']), async (req: AuthRequest, res) => {
  const rows = await db.select().from(subscriptionPayments).where(eq(subscriptionPayments.businessId, req.user!.businessId))
    .orderBy(desc(subscriptionPayments.createdAt)).limit(50);
  res.json(rows.map(({ rawCallback, ...r }) => ({ ...r, amount: Number(r.amount) })));
});

// ---------- Platform admin ----------
function requirePlatformAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isPlatformAdminEmail(req.user?.email)) return res.status(403).json({ error: 'Platform admin only' });
  next();
}

mpesaProtectedRouter.get('/admin/me', (req: AuthRequest, res) => res.json({ isAdmin: isPlatformAdminEmail(req.user?.email) }));

mpesaProtectedRouter.get('/admin/overview', requirePlatformAdmin, async (_req, res) => {
  const [shops] = await db.select({ n: sql<number>`count(*)::int` }).from(businesses);
  const [suspended] = await db.select({ n: sql<number>`count(*)::int` }).from(businesses).where(eq(businesses.isSuspended, true));
  const [active] = await db.select({ n: sql<number>`count(*)::int` }).from(businesses).where(sql`${businesses.planExpiresAt}::timestamptz > now()`);
  const [revenue] = await db.select({ total: sql<number>`coalesce(sum(${subscriptionPayments.amount}),0)::float` }).from(subscriptionPayments)
    .where(eq(subscriptionPayments.status, 'APPLIED'));
  const [month] = await db.select({ total: sql<number>`coalesce(sum(${subscriptionPayments.amount}),0)::float` }).from(subscriptionPayments)
    .where(and(eq(subscriptionPayments.status, 'APPLIED'), sql`${subscriptionPayments.appliedAt} >= date_trunc('month', now())`));
  const [unassigned] = await db.select({ n: sql<number>`count(*)::int` }).from(subscriptionPayments).where(eq(subscriptionPayments.status, 'UNASSIGNED'));
  const [mpesaShops] = await db.select({ n: sql<number>`count(*)::int` }).from(mpesaConfigs);
  res.json({
    totalShops: shops.n, activeShops: active.n, suspendedShops: suspended.n, mpesaConfiguredShops: mpesaShops.n,
    totalRevenue: revenue.total, monthRevenue: month.total, unassignedPayments: unassigned.n,
  });
});

mpesaProtectedRouter.get('/admin/shops', requirePlatformAdmin, async (req, res) => {
  const q = String(req.query.q || '').trim();
  const like = `%${q.replace(/[%_]/g, '')}%`;
  const rows = await db.select({
    id: businesses.id, name: businesses.name, phone: businesses.phone, email: businesses.email, town: businesses.town,
    activePlan: businesses.activePlan, planExpiresAt: businesses.planExpiresAt, isSuspended: businesses.isSuspended,
    createdAt: businesses.createdAt, shopNumber: mpesaConfigs.shopNumber, shortcodeType: mpesaConfigs.shortcodeType,
    shortcode: mpesaConfigs.shortcode, mpesaEnv: mpesaConfigs.environment, c2bRegisteredAt: mpesaConfigs.c2bRegisteredAt,
    staffCount: sql<number>`(select count(*)::int from users u where u.business_id = ${businesses.id})`,
  }).from(businesses).leftJoin(mpesaConfigs, eq(mpesaConfigs.businessId, businesses.id))
    .where(q ? or(ilike(businesses.name, like), ilike(businesses.phone, like), ilike(businesses.email, like), ilike(mpesaConfigs.shopNumber, like)) : undefined)
    .orderBy(desc(businesses.createdAt)).limit(500);
  res.json(rows);
});

mpesaProtectedRouter.patch('/admin/shops/:id', requirePlatformAdmin, async (req: AuthRequest, res) => {
  const b = req.body || {};
  const patch: Partial<typeof businesses.$inferInsert> = { updatedAt: new Date() };
  if (b.activePlan !== undefined) {
    if (!isBillablePlan(b.activePlan)) return res.status(400).json({ error: 'Invalid plan' });
    patch.activePlan = b.activePlan;
  }
  if (b.planExpiresAt !== undefined) {
    const d = new Date(b.planExpiresAt);
    if (isNaN(d.getTime())) return res.status(400).json({ error: 'Invalid expiry date' });
    patch.planExpiresAt = d.toISOString();
  }
  if (b.isSuspended !== undefined) patch.isSuspended = !!b.isSuspended;
  const updated = await db.update(businesses).set(patch).where(eq(businesses.id, req.params.id)).returning({ id: businesses.id });
  if (!updated.length) return res.status(404).json({ error: 'Shop not found' });
  await audit(req, req.params.id, 'ADMIN_SHOP_UPDATE', 'business', req.params.id, { ...b, admin: req.user!.email });
  res.json({ ok: true });
});

mpesaProtectedRouter.get('/admin/payments', requirePlatformAdmin, async (req, res) => {
  const status = String(req.query.status || '');
  const rows = await db.select({
    p: subscriptionPayments, shopName: businesses.name,
  }).from(subscriptionPayments).leftJoin(businesses, eq(businesses.id, subscriptionPayments.businessId))
    .where(status ? eq(subscriptionPayments.status, status) : undefined)
    .orderBy(desc(subscriptionPayments.createdAt)).limit(300);
  res.json(rows.map(({ p, shopName }) => {
    const { rawCallback, ...rest } = p;
    return { ...rest, amount: Number(p.amount), shopName };
  }));
});

// Manual reconciliation of an unassigned platform payment to a shop.
mpesaProtectedRouter.post('/admin/payments/:id/assign', requirePlatformAdmin, async (req: AuthRequest, res) => {
  try {
    const { businessId, plan } = req.body || {};
    if (!businessId || !(await isPlanAvailableForBusiness(businessId, String(plan || '')))) return res.status(400).json({ error: 'Shop and a package available to that business are required' });
    const claimed = await db.update(subscriptionPayments).set({ businessId, plan, status: 'SUCCESS' })
      .where(and(eq(subscriptionPayments.id, req.params.id), eq(subscriptionPayments.status, 'UNASSIGNED'))).returning();
    if (!claimed.length) return res.status(409).json({ error: 'Payment is not unassigned' });
    try {
      const result = await applySubscription(claimed[0].id, businessId, plan, Number(claimed[0].amount), `ADMIN:${req.user!.email}`);
      await audit(req, businessId, 'ADMIN_PAYMENT_ASSIGN', 'subscription_payment', claimed[0].id, result);
      res.json({ ok: true, ...result });
    } catch (err: any) {
      await db.update(subscriptionPayments).set({ businessId: null, plan: null, status: 'UNASSIGNED' }).where(eq(subscriptionPayments.id, claimed[0].id));
      res.status(400).json({ error: err.message });
    }
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

mpesaProtectedRouter.get('/admin/platform-config', requirePlatformAdmin, (_req, res) => {
  const pc = platformConfig();
  res.json({
    configured: !!pc,
    env: pc?.env, shortcodeType: pc?.shortcodeType, shortcode: pc?.shortcode, tillNumber: pc?.tillNumber,
    callbackUrls: platformCallbackUrls(),
  });
});

mpesaProtectedRouter.post('/admin/platform-config/register-c2b', requirePlatformAdmin, async (_req, res) => {
  try {
    const pc = platformConfig();
    if (!pc) return res.status(400).json({ error: 'Platform M-Pesa env vars are not set.' });
    const u = platformCallbackUrls();
    res.json({ ok: true, result: await registerC2bUrls(pc, u.c2bConfirmation, u.c2bValidation) });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

// Silence unused import warnings for users (kept for future staff lookups).
void users;
