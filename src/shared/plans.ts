// Single source of truth for package prices (KES per month). Used by server billing and UI.
export const PLAN_PRICES = {
  STARTER: 399,
  PRO: 999,
  MULTI_BRANCH: 1999,
} as const;

export type BillablePlan = keyof typeof PLAN_PRICES;

export function isBillablePlan(p: unknown): p is BillablePlan {
  return typeof p === 'string' && p in PLAN_PRICES;
}

/** How many whole months an amount pays for on a plan (0 if it doesn't cover one month). */
export function monthsCovered(plan: BillablePlan, amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.floor(amount / PLAN_PRICES[plan]);
}

/** New expiry: extend from the later of now and the current expiry. */
export function extendExpiry(currentExpiry: string | null | undefined, months: number, now = new Date()): string {
  const current = currentExpiry ? new Date(currentExpiry) : null;
  const base = current && !isNaN(current.getTime()) && current > now ? current : now;
  const next = new Date(base.getTime());
  next.setDate(next.getDate() + 30 * months);
  return next.toISOString();
}
