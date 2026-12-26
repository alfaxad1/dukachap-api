/** Configurable industry catalogue and illustrative KES/month prices for Duka Chapchap 2.0. */
export type IndustryPlan = { code: string; name: string; monthlyKes: number | null; audience: string; modules: string[]; limits: Record<string, number | 'custom'> };
export type Industry = { code: string; name: string; types: string[]; sizing: string[]; plans: IndustryPlan[] };
const p = (code:string,name:string,monthlyKes:number|null,audience:string,modules:string[],limits:Record<string,number|'custom'>={}):IndustryPlan=>({code,name,monthlyKes,audience,modules,limits});
export const INDUSTRY_CATALOG: Industry[] = [
 {code:'retail',name:'Retail & Shops',types:['Kiosk','Small shop','Minimarket','Boutique'],sizing:['One outlet','2–3 outlets','4+ outlets'],plans:[p('STARTER','Kiosk Starter',399,'Kiosks and micro-retailers',['pos','inventory','sales','expenses']),p('PRO','Biashara Pro',999,'Growing retail shops',['pos','inventory','sales','expenses','customers','reports','employees']),p('MULTI_BRANCH','Multi-Branch',1999,'Larger retailers and small chains',['all-core','branches','central-stock'])]},
 {code:'supermarket',name:'Supermarkets',types:['Small supermarket','Medium supermarket','Supermarket chain'],sizing:['1 outlet / up to 2 tills','1 outlet / 3–6 tills','Multiple outlets / 7+ tills'],plans:[p('STARTER','Supermarket Starter',2999,'Small supermarkets',['pos','departments','barcode','inventory','suppliers']),p('PRO','Supermarket Professional',6999,'Medium supermarkets',['pos','departments','barcode','warehouses','procurement','staff-permissions','reports']),p('ENTERPRISE','Supermarket Enterprise',14999,'Large supermarkets and small chains',['all-supermarket','central-management','branch-analytics'])]},
 {code:'hospitality',name:'Hotels & Hospitality',types:['Guesthouse','Lodge','Hotel','Hotel group'],sizing:['Up to 15 rooms','16–60 rooms','60+ rooms / multiple properties'],plans:[p('STARTER','Hospitality Starter',2999,'Small guesthouses and lodges',['rooms','reservations','guests','billing']),p('PRO','Hospitality Professional',6999,'Medium hotels',['rooms','reservations','housekeeping','restaurant','guest-billing','reports']),p('ENTERPRISE','Hospitality Enterprise',14999,'Large hotels and hotel groups',['all-hospitality','multi-property','integrations'])]},
 {code:'pharmacy',name:'Pharmacies',types:['Independent pharmacy','Community pharmacy','Pharmacy chain'],sizing:['1 outlet / small team','1 outlet / larger team','Multiple outlets'],plans:[p('STARTER','Pharmacy Starter',1999,'Small independent pharmacies',['pos','medicine-catalogue','batch-expiry','suppliers']),p('PRO','Pharmacy Professional',3999,'Established pharmacies',['pos','batch-expiry','traceability','branch-stock','reports']),p('ENTERPRISE','Pharmacy Enterprise',7999,'Large pharmacies and small chains',['all-pharmacy','multi-branch','advanced-controls'])]},
 {code:'restaurant',name:'Restaurants & Food',types:['Small eatery','Restaurant','Restaurant group'],sizing:['One service point','Multiple service areas','Multiple outlets'],plans:[p('STARTER','Restaurant Starter',999,'Small eateries',['menu','orders','pos']),p('PRO','Restaurant Professional',2499,'Established restaurants',['menu','tables','kitchen-orders','recipes','ingredients','food-costing']),p('ENTERPRISE','Restaurant Enterprise',4999,'Large restaurants and groups',['all-restaurant','multi-outlet','central-reports'])]},
 {code:'wholesale',name:'Wholesale & Distribution',types:['Wholesaler','Distributor','Warehouse distributor'],sizing:['One warehouse','2–3 warehouses','4+ warehouses / regional distribution'],plans:[p('STARTER','Wholesale Starter',1999,'Small wholesalers',['bulk-sales','inventory','customers']),p('PRO','Wholesale Professional',4999,'Growing distributors',['bulk-pricing','credit','warehouses','procurement','deliveries']),p('ENTERPRISE','Wholesale Enterprise',9999,'Large distributors',['all-wholesale','multi-warehouse','distribution-analytics'])]},
 {code:'manufacturing',name:'Manufacturing',types:['Small producer','Factory','Industrial operation'],sizing:['Single production line','Multiple production lines','Multiple facilities'],plans:[p('STARTER','Manufacturing Starter',4999,'Small production businesses',['raw-materials','finished-goods','production-records']),p('PRO','Manufacturing Professional',9999,'Medium manufacturers',['bills-of-materials','production-planning','quality-records','costing']),p('ENTERPRISE','Manufacturing Enterprise',null,'Large industrial operations',['all-manufacturing','multi-facility','custom-integrations'])]},
 ...[
 ['salon','Salons & Beauty',['Salon','Barbershop','Spa'],[999,1999,4999]],['agriculture','Agriculture',['Farm','Agro-dealer','Agribusiness'],[999,2499,5999]],['fashion','Fashion & Boutiques',['Boutique','Fashion retailer','Clothing wholesaler'],[999,1999,4999]],['services','Professional Services',['Consultancy','Agency','Professional practice'],[999,1999,4999]],['construction','Construction & Contracting',['Contractor','Construction company','Supplier'],[1999,4999,null]],['logistics','Logistics & Transport',['Courier','Transport operator','Logistics company'],[1999,4999,null]]
 ].map(([code,name,types,prices])=>({code:String(code),name:String(name),types:types as string[],sizing:['Sole operator / small team','Growing team','Multiple teams / sites'],plans:(prices as (number|null)[]).map((v,i)=>p(['STARTER','PRO','ENTERPRISE'][i],['Starter','Professional','Enterprise'][i],v,['Smaller operators','Growing businesses','Large operations'][i],['sales','customers','finance','reports']))}))
];

// Broad business directory. This is a practical starting taxonomy, not a closed list;
// the "Other / Not listed" route covers business models outside the directory.
const additionalIndustries: Array<[string,string,string[]]> = [
 ['education','Education & Training',['School','College','Training centre','Tutor','Online learning provider']],
 ['healthcare','Healthcare & Wellness',['Clinic','Dental practice','Diagnostic centre','Wellness centre','Veterinary practice']],
 ['automotive','Automotive & Mobility',['Garage','Auto dealer','Car wash','Tyre shop','Spare-parts dealer']],
 ['hardware','Hardware & Building Materials',['Hardware shop','Building-material supplier','Electrical shop','Plumbing supplier']],
 ['ecommerce','E-commerce & Online Selling',['Online store','Social-commerce seller','Marketplace seller']],
 ['real_estate','Real Estate & Property',['Property manager','Estate agent','Landlord','Property developer']],
 ['beauty_wellness','Beauty, Fitness & Personal Care',['Gym','Fitness studio','Spa','Barbershop','Beauty studio']],
 ['laundry','Laundry & Cleaning',['Laundry','Dry cleaner','Cleaning company','Pest-control service']],
 ['events','Events & Entertainment',['Event planner','Venue','Equipment hire','Entertainment business']],
 ['travel','Travel & Tourism',['Travel agency','Tour operator','Tour guide','Car hire']],
 ['fisheries','Fisheries & Aquaculture',['Fish farm','Fish trader','Fishing cooperative','Aquaculture supplier']],
 ['energy','Energy, Fuel & Utilities',['Fuel station','LPG dealer','Solar installer','Water supplier']],
 ['security','Security & Safety Services',['Security company','Guarding service','CCTV installer','Safety supplier']],
 ['media','Media, Marketing & Creative',['Marketing agency','Production house','Photographer','Printing business']],
 ['technology','Technology & IT Services',['IT support','Software company','Telecom dealer','Electronics repair']],
 ['finance','Accounting & Financial Services',['Accounting firm','Bookkeeper','Microfinance operator','Insurance agency']],
 ['nonprofit','Non-profit & Community Organisations',['NGO','Community organisation','Association','Cooperative']],
 ['childcare','Childcare & Care Services',['Daycare','Children centre','Home-care provider']],
 ['repair','Repair & Maintenance Services',['Appliance repair','Electronics repair','Equipment maintenance','Workshop']],
 ['personal_services','Personal & Local Services',['Tailor','Laundry agent','Photocopy shop','Cyber cafe','Other local service']],
 ['furniture','Furniture & Homeware',['Furniture maker','Furniture shop','Homeware retailer','Interior business']],
 ['import_export','Import & Export',['Importer','Exporter','Clearing agent','Cross-border trader']],
 ['b2b_supply','B2B Supply & Procurement',['Office supplier','Institutional supplier','Tender supplier','Corporate procurement']],
];
for (const [code,name,types] of additionalIndustries) {
  if (!INDUSTRY_CATALOG.some(x=>x.code===code)) INDUSTRY_CATALOG.push({
    code,name,types,sizing:['Solo / micro business','Small team / one location','Growing team / several locations'],
    plans:[p('STARTER',`${name} Starter`,999,'Small operators',['sales','customers','expenses','finance','reports']),p('PRO',`${name} Professional`,2499,'Growing businesses',['sales','customers','expenses','finance','reports','inventory','staff','workflows']),p('ENTERPRISE',`${name} Enterprise`,6999,'Large or multi-location operations',['all-core','multi-branch','permissions','advanced-analytics'])]
  });
}
INDUSTRY_CATALOG.push({code:'other',name:'Other / Not listed',types:['Other'],sizing:['Micro / solo','Small','Growing','Large / enterprise'],plans:[]});
export function getIndustry(code:string){return INDUSTRY_CATALOG.find(x=>x.code===code);}
export function recommendPlan(industryCode:string, scaleIndex:number){const industry=getIndustry(industryCode); if(!industry)return null; return industry.plans[Math.max(0,Math.min(2,scaleIndex))] ?? industry.plans[0];}
