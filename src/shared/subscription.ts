import { isBillablePlan } from './plans.ts';

export function hasActiveSubscription(business: { activePlan?: string | null; planExpiresAt?: string | null; isSuspended?: boolean | null } | null | undefined, now = Date.now()): boolean {
  return !!business && !business.isSuspended && isBillablePlan(business.activePlan) && !!business.planExpiresAt && Number.isFinite(Date.parse(business.planExpiresAt)) && Date.parse(business.planExpiresAt) > now;
}

export function subscriptionPathAllowed(path: string, method: string): boolean {
  if (method === 'GET' && ['/auth/me', '/billing/info', '/billing/history'].includes(path)) return true;
  if (method === 'GET' && /^\/billing\/payments\/[^/]+$/.test(path)) return true;
  return method === 'POST' && ['/billing/stk', '/billing/claim-c2b'].includes(path);
}

export function confirmedPaymentUsable(payment: { status: string; amount: string | number; businessId?: string | null } | undefined, requiredAmount: number): boolean {
  return !!payment && ['SUCCESS', 'RESERVED'].includes(payment.status) && !payment.businessId && Number(payment.amount) >= requiredAmount;
}