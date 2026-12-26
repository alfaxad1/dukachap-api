import { Router } from 'express';
import crypto from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { businesses, users, signupIntents, subscriptionPayments } from '../db/schema.ts';
import { rateLimitAuth } from '../middleware/auth.ts';
import { platformConfig, stkPush, formatPhone } from './daraja.ts';
import { PLAN_PRICES, isBillablePlan, extendExpiry } from '../shared/plans.ts';
import { confirmedPaymentUsable } from '../shared/subscription.ts';
import { hashCredential } from './db-service.ts';
import { sendAccountEmails, sendTrialWelcome } from './account-emails.ts';

export const onboardingRouter = Router();
const digest = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

onboardingRouter.get('/onboarding/info', (_req, res) => {
  const pc = platformConfig();
  res.json({ prices: PLAN_PRICES, stkAvailable: !!pc, payTo: pc ? { type: pc.shortcodeType, number: pc.shortcodeType === 'till' ? pc.tillNumber : pc.shortcode } : process.env.PLATFORM_MPESA_TILL_NUMBER ? { type: 'till', number: process.env.PLATFORM_MPESA_TILL_NUMBER } : null });
});

onboardingRouter.post('/onboarding/intents', rateLimitAuth(10, 60), async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = formatPhone(String(req.body.phone || ''));
    const plan = req.body.plan;
    if (!emailPattern.test(email) || !phone || !isBillablePlan(plan)) return res.status(400).json({ error: 'Enter a valid email, mobile number and package.' });
    const token = crypto.randomBytes(32).toString('hex');
    const id = crypto.randomBytes(6).toString('hex').toUpperCase();
    await db.insert(signupIntents).values({ id, tokenHash: digest(token), email, phone, plan, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
    res.status(201).json({ id, token, plan, amount: PLAN_PRICES[plan], accountReference: id });
  } catch (error) { console.error('Checkout creation failed', error); res.status(503).json({ error: 'Checkout is unavailable. Please try again later.' }); }
});

onboardingRouter.use('/onboarding/intents/:id', rateLimitAuth(30, 60), async (req, res, next) => {
  try {
    const token = String(req.headers['x-checkout-token'] || '');
    const [intent] = await db.select().from(signupIntents).where(and(eq(signupIntents.id, req.params.id), eq(signupIntents.tokenHash, digest(token)))).limit(1);
    if (!token || !intent || intent.businessId || intent.expiresAt.getTime() <= Date.now()) return res.status(401).json({ error: 'Checkout has expired or was already used. Start a new checkout.' });
    res.locals.intent = intent;
    next();
  } catch { res.status(503).json({ error: 'Unable to verify checkout.' }); }
});

onboardingRouter.post('/onboarding/intents/:id/stk', async (_req, res) => {
  try {
    const intent = res.locals.intent as typeof signupIntents.$inferSelect;
    const pc = platformConfig();
    if (!pc || !isBillablePlan(intent.plan)) return res.status(503).json({ error: 'M-Pesa package payments are not configured yet.' });
    // Reserve a durable attempt in a short transaction before contacting Daraja.
    const amount = PLAN_PRICES[intent.plan];
    const id = crypto.randomUUID();
    await db.transaction(async tx => {
      const [locked] = await tx.select().from(signupIntents).where(eq(signupIntents.id, intent.id)).for('update');
      if (!locked || locked.paymentId) throw new Error('A payment already exists. Check its status before starting again.');
      await tx.insert(subscriptionPayments).values({ id, plan: intent.plan, months: 1, amount: String(amount), method: 'STK', phone: intent.phone, status: 'INITIATING' });
      await tx.update(signupIntents).set({ paymentId: id }).where(eq(signupIntents.id, intent.id));
    });
    try {
      const push = await stkPush(pc, { amount, phone: intent.phone, accountReference: intent.id, transactionDesc: 'Duka package' });
      await db.update(subscriptionPayments).set({ checkoutRequestId: push.checkoutRequestId, merchantRequestId: push.merchantRequestId, status: 'PENDING' }).where(eq(subscriptionPayments.id, id));
    } catch (error) {
      // An uncertain network result must never trigger a duplicate prompt automatically.
      await db.update(subscriptionPayments).set({ status: 'REVIEW_REQUIRED', resultDesc: 'Prompt status uncertain. Contact the platform owner before making another payment.' }).where(eq(subscriptionPayments.id, id));
      throw error;
    }
    res.json({ status: 'PENDING' });
  } catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : 'Could not send payment prompt.' }); }
});

onboardingRouter.get('/onboarding/intents/:id', async (_req, res) => {
  const intent = res.locals.intent as typeof signupIntents.$inferSelect;
  const [payment] = intent.paymentId ? await db.select().from(subscriptionPayments).where(eq(subscriptionPayments.id, intent.paymentId)) : [];
  res.json({ status: payment?.status || 'UNPAID', receiptNo: payment?.receiptNo, resultDesc: payment?.resultDesc, email: intent.email, phone: intent.phone, plan: intent.plan });
});

onboardingRouter.post('/onboarding/intents/:id/c2b', async (req, res) => {
  try {
    const intent = res.locals.intent as typeof signupIntents.$inferSelect;
    const receipt = String(req.body.receiptNo || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{8,12}$/.test(receipt) || !isBillablePlan(intent.plan)) return res.status(400).json({ error: 'Enter a valid M-Pesa receipt.' });
    await db.transaction(async tx => {
      const [locked] = await tx.select().from(signupIntents).where(eq(signupIntents.id, intent.id)).for('update');
      if (!locked || locked.paymentId) throw new Error('A payment is already linked to this checkout.');
      const [payment] = await tx.select().from(subscriptionPayments).where(eq(subscriptionPayments.receiptNo, receipt)).for('update');
      if (!payment || payment.status !== 'UNASSIGNED' || payment.businessId || Number(payment.amount) < PLAN_PRICES[intent.plan as keyof typeof PLAN_PRICES]) throw new Error('Payment not received, already used, or insufficient for this package.');
      // Receipt knowledge alone is not ownership. Paybill reference or unmasked payer phone must match.
      if (payment.billRefNumber !== intent.id && formatPhone(payment.phone || '') !== intent.phone) throw new Error('We cannot verify this payment belongs to your checkout. Contact the platform owner to match it.');
      await tx.update(subscriptionPayments).set({ status: 'RESERVED', plan: intent.plan, months: 1 }).where(eq(subscriptionPayments.id, payment.id));
      await tx.update(signupIntents).set({ paymentId: payment.id }).where(eq(signupIntents.id, intent.id));
    });
    res.json({ status: 'RESERVED' });
  } catch (error: any) { res.status(400).json({ error: error.message }); }
});

onboardingRouter.post('/auth/register', rateLimitAuth(10, 60), async (req, res) => {
  try {
    const { intentId, checkoutToken, password } = req.body;
    const email = String(req.body.email || '').trim().toLowerCase();
    const ownerName = String(req.body.ownerName || '').trim();
    const businessName = String(req.body.businessName || '').trim();
    const location = String(req.body.town || '').trim();
    const phone = formatPhone(String(req.body.phone || ''));
    if (!emailPattern.test(email) || !phone || !ownerName || !businessName || !location || ownerName.length > 120 || businessName.length > 160 || location.length > 240 || typeof password !== 'string' || password.length < 8 || password.length > 128) return res.status(400).json({ error: 'Complete all account details and use a password of 8–128 characters.' });
    const passwordHash = await hashCredential(password);

    // A direct registration starts a 21-day full-access trial. Paid checkout registration
    // remains supported below for existing checkout links and completed payment intents.
    if (!intentId && !checkoutToken) {
      const result = await db.transaction(async tx => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 2026))`);
        const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
        if (existing) throw new Error('An account with this email already exists. Sign in instead.');
        const businessId = crypto.randomUUID();
        const trialEndsAt = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000).toISOString();
        // Keep planExpiresAt valid for older clients; trialEndsAt is the authoritative trial window.
        await tx.insert(businesses).values({ id: businessId, name: businessName, phone, email, town: location, address: location, currency: 'KSh', activePlan: 'STARTER', planExpiresAt: trialEndsAt, trialEndsAt });
        await tx.insert(users).values({ id: crypto.randomUUID(), businessId, email, name: ownerName, role: 'OWNER', passwordHash, phone });
        return { email, name: ownerName, shopName: businessName, location, phone, plan: 'TRIAL', months: 0, amount: 0, receipt: '', invoiceId: `TRIAL-${businessId.slice(0, 8).toUpperCase()}`, expiresAt: trialEndsAt };
      });
      const emailsSent = await sendTrialWelcome(result);
      return res.status(201).json({ created: true, email, emailsSent, trialDays: 21, trialEndsAt: result.expiresAt });
    }
    if (typeof intentId !== 'string' || typeof checkoutToken !== 'string') return res.status(400).json({ error: 'Checkout details are incomplete.' });
    const result = await db.transaction(async tx => {
      // Serialize registrations for one email even across independent checkout intents.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 2026))`);
      const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing) throw new Error('An account with this email already exists. Sign in instead.');
      const [intent] = await tx.select().from(signupIntents).where(and(eq(signupIntents.id, intentId), eq(signupIntents.tokenHash, digest(checkoutToken)))).for('update');
      if (!intent || intent.businessId || intent.expiresAt.getTime() <= Date.now() || intent.email !== email || intent.phone !== phone || !intent.paymentId || !isBillablePlan(intent.plan)) throw new Error('A confirmed payment matching your email and mobile is required.');
      const [payment] = await tx.select().from(subscriptionPayments).where(eq(subscriptionPayments.id, intent.paymentId)).for('update');
      if (!confirmedPaymentUsable(payment, PLAN_PRICES[intent.plan])) throw new Error('Payment is not confirmed or has already been used.');
      const businessId = crypto.randomUUID();
      const planExpiresAt = extendExpiry(null, 1);
      await tx.insert(businesses).values({ id: businessId, name: businessName, phone, email, town: location, address: location, currency: 'KSh', activePlan: intent.plan, planExpiresAt });
      await tx.insert(users).values({ id: crypto.randomUUID(), businessId, email, name: ownerName, role: 'OWNER', passwordHash, phone });
      await tx.update(subscriptionPayments).set({ businessId, status: 'APPLIED', appliedAt: new Date(), appliedBy: 'PAID_SIGNUP' }).where(eq(subscriptionPayments.id, payment.id));
      await tx.update(signupIntents).set({ businessId }).where(eq(signupIntents.id, intent.id));
      return { email, name: ownerName, shopName: businessName, location, phone, plan: intent.plan, months: 1, amount: Number(payment.amount), receipt: payment.receiptNo || '', invoiceId: `DC-${payment.id.slice(0, 8).toUpperCase()}`, expiresAt: planExpiresAt };
    });
    const emailsSent = await sendAccountEmails(result);
    // Account creation does not silently sign the new owner in.
    res.status(201).json({ created: true, email, emailsSent });
  } catch (error: any) { console.error('Registration failed', error.message); res.status(400).json({ error: error.message || 'Unable to create account.' }); }
});

// Duka Chapchap 2.0: transparent industry catalogue and no-payment trial signup.
import { INDUSTRY_CATALOG, getIndustry, recommendPlan } from '../shared/industry-catalog.ts';
import { recommendOtherBusiness } from '../shared/business-recommender.ts';
onboardingRouter.get('/v2/catalog', (_req, res) => {
  res.json({ currency: 'KES', trialDays: 21, paymentRequiredAtSignup: false, pricesAreIllustrative: true, industries: INDUSTRY_CATALOG });
});

// Recommend a fit-for-purpose package for an unlisted business. This is a transparent
// rule-based engine; it does not send business descriptions to a third-party AI service.
onboardingRouter.post('/v2/recommendations', rateLimitAuth(20, 60), (req, res) => {
  const businessDescription = String(req.body.businessDescription || '').trim();
  if (businessDescription.length < 20 || businessDescription.length > 600) {
    return res.status(400).json({ error: 'Please describe what your business does in 20–600 characters.' });
  }
  const recommendation = recommendOtherBusiness({
    businessDescription,
    operationType: String(req.body.operationType || '').slice(0, 100),
    employees: req.body.employees,
    outlets: req.body.outlets,
    monthlyTransactions: req.body.monthlyTransactions,
  });
  return res.json(recommendation);
});

onboardingRouter.post('/v2/trials', rateLimitAuth(8, 60), async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const phone = formatPhone(String(req.body.phone || ''));
    const ownerName = String(req.body.ownerName || '').trim();
    const businessName = String(req.body.businessName || '').trim();
    const location = String(req.body.location || '').trim();
    const industryCode = String(req.body.industryCode || '');
    const businessType = String(req.body.businessType || '').trim();
    const businessSize = String(req.body.businessSize || '').trim();
    const businessDescription = String(req.body.businessDescription || '').trim();
    const operationType = String(req.body.operationType || '').trim().slice(0, 100);
    const employees = Number(req.body.employees || 1);
    const outlets = Number(req.body.outlets || 1);
    const monthlyTransactions = Number(req.body.monthlyTransactions || 100);
    const password = req.body.password;
    const industry = getIndustry(industryCode);
    const isOther = industryCode === 'other';
    const validOther = !isOther || (businessDescription.length >= 20 && businessDescription.length <= 600 && Number.isInteger(employees) && employees >= 1 && employees <= 10000 && Number.isInteger(outlets) && outlets >= 1 && outlets <= 1000 && Number.isInteger(monthlyTransactions) && monthlyTransactions >= 0 && monthlyTransactions <= 10000000);
    const validStandard = isOther || (!!industry && industry.types.includes(businessType) && industry.sizing.includes(businessSize));
    if (!emailPattern.test(email) || !phone || !ownerName || !businessName || !location || !businessType || !businessSize || !industry || !validStandard || !validOther || typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Complete all business and account details using a valid industry, business type and size. If you select Other, provide a business description and operating scale.' });
    }
    const passwordHash = await hashCredential(password);
    const chosenScale = industry.sizing.indexOf(businessSize);
    const customRecommendation = isOther ? recommendOtherBusiness({ businessDescription, operationType, employees, outlets, monthlyTransactions }) : null;
    const suggested = customRecommendation
      ? customRecommendation.plans.find(plan => plan.code === customRecommendation.recommendedPlan)
      : recommendPlan(industryCode, chosenScale);
    const started = new Date();
    const expires = new Date(started.getTime() + 21 * 24 * 60 * 60 * 1000);
    const businessId = crypto.randomUUID();
    await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${email}, 2026))`);
      const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (existing) throw new Error('An account with this email already exists. Sign in instead.');
      await tx.insert(businesses).values({
        id: businessId, name: businessName, phone, email, town: location, address: location, currency: 'KSh',
        activePlan: 'TRIAL', planExpiresAt: expires.toISOString(), industryCode, businessType, businessSize,
        configuration: {
          modules: suggested?.modules || [], trial: true, recommendedPlan: suggested?.code || 'STARTER',
          recommendedMonthlyKes: customRecommendation ? suggested?.monthlyKes : suggested?.monthlyKes ?? null,
          branches: outlets,
          ...(customRecommendation ? { customBusiness: { description: businessDescription, operationType, employees, outlets, monthlyTransactions, detectedNeeds: customRecommendation.detectedNeeds, scaleLabel: customRecommendation.scaleLabel, plans: customRecommendation.plans, pricingNote: customRecommendation.pricingNote } } : {})
        },
        trialStartedAt: started, trialExpiresAt: expires, subscriptionStatus: 'TRIALING'
      });
      await tx.insert(users).values({ id: crypto.randomUUID(), businessId, email, name: ownerName, role: 'OWNER', passwordHash, phone });
    });
    res.status(201).json({ created: true, trialDays: 21, trialStartedAt: started.toISOString(), trialExpiresAt: expires.toISOString(), recommendedPlan: suggested?.code || 'STARTER', recommendedMonthlyKes: suggested?.monthlyKes ?? null, message: 'Your 21-day free trial is ready. No payment was taken.' });
  } catch (error: any) {
    console.error('Trial registration failed', error.message);
    res.status(400).json({ error: error.message || 'Unable to create trial account.' });
  }
});

