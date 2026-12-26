import { isBillablePlan } from './plans.ts';

export function hasActiveTrial(business: { subscriptionStatus?: string | null; trialExpiresAt?: Date | string | null; trialEndsAt?: string | null }, now = Date.now()): boolean {
  const raw = business?.trialExpiresAt || business?.trialEndsAt;
  const expiry = raw instanceof Date ? raw.getTime() : Date.parse(String(raw || ''));
  const isNewTrial = business?.subscriptionStatus === 'TRIALING';
  const isLegacyTrial = !!business?.trialEndsAt;
  return (isNewTrial || isLegacyTrial) && Number.isFinite(expiry) && expiry > now;
}

export function hasActiveSubscription(business: { activePlan?: string | null; planExpiresAt?: string | null; isSuspended?: boolean | null; subscriptionStatus?: string | null; trialExpiresAt?: Date | string | null; trialEndsAt?: string | null } | null | undefined, now = Date.now()): boolean {
  const hasValidExpiry = !!business?.planExpiresAt && Number.isFinite(Date.parse(business.planExpiresAt)) && Date.parse(business.planExpiresAt) > now;
  const isActiveCustomPlan = business?.subscriptionStatus === 'ACTIVE' && /^CUSTOM_(ESSENTIAL|GROWTH|SCALE)$/.test(String(business?.activePlan || ''));
  return !!business && !business.isSuspended && (hasActiveTrial(business, now) || (hasValidExpiry && (isBillablePlan(business.activePlan) || isActiveCustomPlan)));
}

export function subscriptionPathAllowed(path: string, method: string): boolean {
  if (method === 'GET' && ['/auth/me', '/billing/info', '/billing/history'].includes(path)) return true;
  if (method === 'GET' && /^\/billing\/payments\/[^/]+$/.test(path)) return true;
  return method === 'POST' && ['/billing/stk', '/billing/claim-c2b'].includes(path);
}

export function confirmedPaymentUsable(payment: { status: string; amount: string | number; businessId?: string | null } | undefined, requiredAmount: number): boolean {
  return !!payment && ['SUCCESS', 'RESERVED'].includes(payment.status) && !payment.businessId && Number(payment.amount) >= requiredAmount;
}