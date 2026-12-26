/** Rule-based fallback for businesses not represented by a named catalogue category.
 * Prices are indicative KES/month and include a platform sustainability allowance;
 * they must be reviewed against actual support, hosting and payment costs before launch.
 */
export type OtherBusinessInput = {
  businessDescription: string;
  operationType?: string;
  employees?: number;
  outlets?: number;
  monthlyTransactions?: number;
};
export type RecommendedPlan = {
  code: string; name: string; monthlyKes: number; audience: string;
  modules: string[]; limits: Record<string, number | 'custom'>;
};
const roundUp = (n: number, step = 50) => Math.ceil(n / step) * step;
const clamp = (n: unknown, min: number, max: number, fallback: number) => {
  const value = Number(n);
  return Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value))) : fallback;
};
export function recommendOtherBusiness(input: OtherBusinessInput) {
  const description = String(input.businessDescription || '').trim().slice(0, 600);
  const words = description.toLowerCase();
  const employees = clamp(input.employees, 1, 10000, 1);
  const outlets = clamp(input.outlets, 1, 1000, 1);
  const transactions = clamp(input.monthlyTransactions, 0, 10000000, 100);
  const modules = new Set<string>(['sales', 'customers', 'expenses', 'finance', 'reports']);
  const add = (pattern: RegExp, ...names: string[]) => { if (pattern.test(words)) names.forEach(x => modules.add(x)); };
  add(/stock|inventory|goods|products|materials|spare parts|supplies/, 'inventory', 'suppliers', 'low-stock-alerts');
  add(/appointment|booking|reservation|schedule|session/, 'appointments', 'calendar', 'booking-management');
  add(/room|hotel|guest|accommodation|lodg/, 'rooms', 'reservations', 'guest-management');
  add(/deliver|dispatch|transport|fleet|courier|route/, 'dispatch', 'routes', 'fleet-management');
  add(/manufactur|production|factory|assembly|processing/, 'production', 'raw-materials', 'costing');
  add(/project|construction|contract|site|job card/, 'projects', 'job-costing', 'task-management');
  add(/class|school|training|student|course|tuition/, 'learners', 'courses', 'fee-management');
  add(/clinic|patient|medical|health|dental|veterinary/, 'appointments', 'client-records', 'service-records');
  add(/salon|barber|beauty|spa|massage/, 'appointments', 'staff-commissions', 'service-menu');
  add(/farm|agri|crop|livestock|fish|aquaculture|poultry/, 'farm-records', 'inputs', 'harvest-tracking');
  add(/rent|property|tenant|estate|lease/, 'properties', 'tenants', 'rent-ledger');
  add(/repair|maintenance|workshop|garage|mechanic/, 'job-cards', 'service-history', 'parts-inventory');
  add(/restaurant|food|catering|bakery|cafe|eatery/, 'menu', 'orders', 'recipe-costing');
  add(/wholesale|distribut|bulk|warehouse/, 'bulk-pricing', 'warehouses', 'procurement');
  add(/invoice|consult|agency|professional|accounting|legal|design|creative|digital/, 'invoicing', 'client-projects', 'time-tracking');
  if (outlets > 1) modules.add('multi-branch');
  const complexity = [...modules].filter(x => !['sales','customers','expenses','finance','reports'].includes(x)).length;
  const scale = employees <= 2 && outlets === 1 && transactions <= 300 ? 0
    : employees <= 5 && outlets <= 2 && transactions <= 1500 ? 1
    : employees <= 15 && outlets <= 4 && transactions <= 6000 ? 2
    : employees <= 50 && outlets <= 10 ? 3 : 4;
  const base = [499, 799, 1499, 2999, 5999][scale];
  const complexityFee = Math.min(400, complexity * 50) + Math.max(0, outlets - 1) * 150 + Math.max(0, employees - 5) * 10;
  const essential = roundUp(base + complexityFee);
  const growth = roundUp(Math.max(essential * 1.65, essential + 500));
  const scalePrice = roundUp(Math.max(growth * 1.6, growth + 1000));
  const moduleList = [...modules];
  const plans: RecommendedPlan[] = [
    { code:'CUSTOM_ESSENTIAL', name:'Essential', monthlyKes:essential, audience:'For a small owner-managed business getting organised', modules:moduleList.slice(0, Math.max(6, Math.ceil(moduleList.length * .65))), limits:{ users:Math.max(2,employees), branches:Math.min(outlets,2) } },
    { code:'CUSTOM_GROWTH', name:'Growth', monthlyKes:growth, audience:'For a growing team that needs more control and reporting', modules:moduleList, limits:{ users:Math.max(5,employees * 2), branches:Math.max(2,outlets) } },
    { code:'CUSTOM_SCALE', name:'Scale', monthlyKes:scalePrice, audience:'For multi-team or multi-location operations', modules:[...moduleList,'advanced-analytics','role-permissions','automation'], limits:{ users:'custom', branches:'custom' } },
  ];
  const suggested = plans[scale >= 3 ? 2 : scale >= 2 ? 1 : 0];
  return {
    categoryCode:'other', categoryName:'Other / Custom business', businessDescription:description,
    detectedNeeds:moduleList, scaleLabel:['Micro / solo','Small','Growing','Large','Enterprise'][scale],
    pricingNote:'Indicative monthly pricing in KES. The package includes a platform sustainability allowance and should be reviewed against actual operating costs. You can review the package before subscribing.',
    plans, recommendedPlan:suggested.code,
  };
}
