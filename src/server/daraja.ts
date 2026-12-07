// Safaricom Daraja client: OAuth, STK Push, STK Query and C2B URL registration.
// Pure helpers (formatPhone, buildStkPayload, ...) have no DB imports so they can be unit tested.

export type DarajaEnv = 'sandbox' | 'production';
export type ShortcodeType = 'till' | 'paybill';

export interface DarajaConfig {
  env: DarajaEnv;
  shortcodeType: ShortcodeType;
  shortcode: string; // Store number / HO for till, Paybill number for paybill
  tillNumber?: string | null; // Required for till
  consumerKey: string;
  consumerSecret: string;
  passkey: string;
  callbackUrl: string; // base, e.g. https://host/api/pay/stk/123456 (no trailing slash)
}

export function darajaBaseUrl(env: DarajaEnv) {
  return env === 'production' ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke';
}

/** Normalise 07.., 01.., +254.., 254.., 7.. into 2547XXXXXXXX / 2541XXXXXXXX. Returns null if invalid. */
export function formatPhone(input: string): string | null {
  let p = String(input || '').replace(/[\s\-()]/g, '').replace(/^\+/, '');
  if (/^0[17]\d{8}$/.test(p)) p = '254' + p.slice(1);
  else if (/^[17]\d{8}$/.test(p)) p = '254' + p;
  return /^254[17]\d{8}$/.test(p) ? p : null;
}

export function darajaTimestamp(d = new Date()): string {
  // Daraja expects Kenyan time YYYYMMDDHHmmss
  const eat = new Date(d.getTime() + 3 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    eat.getUTCFullYear() + pad(eat.getUTCMonth() + 1) + pad(eat.getUTCDate()) +
    pad(eat.getUTCHours()) + pad(eat.getUTCMinutes()) + pad(eat.getUTCSeconds())
  );
}

export function stkPassword(shortcode: string, passkey: string, timestamp: string) {
  return Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
}

export function validateConfigShape(c: { shortcodeType: string; shortcode?: string | null; tillNumber?: string | null }): string | null {
  if (c.shortcodeType !== 'till' && c.shortcodeType !== 'paybill') return 'Type must be Till or Paybill.';
  if (!c.shortcode || !/^\d{5,8}$/.test(c.shortcode)) return 'Enter a valid shortcode (store number / paybill), 5–8 digits.';
  if (c.shortcodeType === 'till' && (!c.tillNumber || !/^\d{5,8}$/.test(c.tillNumber)))
    return 'Till type needs both the store number (shortcode) and the till number.';
  return null;
}

export function buildStkPayload(
  config: Pick<DarajaConfig, 'env' | 'shortcode' | 'shortcodeType' | 'tillNumber' | 'passkey' | 'callbackUrl'>,
  opts: { amount: number; phone: string; accountReference?: string; transactionDesc?: string },
  timestamp = darajaTimestamp(),
) {
  const formattedPhone = formatPhone(opts.phone);
  if (!formattedPhone) throw new Error('Invalid Safaricom phone number.');
  return {
    BusinessShortCode: config.shortcode,
    Password: stkPassword(config.shortcode, config.passkey, timestamp),
    Timestamp: timestamp,
    TransactionType:
      config.env === 'sandbox' && config.shortcode === '174379'
        ? 'CustomerPayBillOnline'
        : config.shortcodeType === 'till'
        ? 'CustomerBuyGoodsOnline'
        : 'CustomerPayBillOnline',
    Amount: Math.ceil(opts.amount),
    PartyA: formattedPhone,
    PartyB: config.shortcodeType === 'till' && config.tillNumber ? config.tillNumber : config.shortcode,
    PhoneNumber: formattedPhone,
    CallBackURL: config.callbackUrl,
    AccountReference: (opts.accountReference || 'DukaChap').slice(0, 12),
    TransactionDesc: (opts.transactionDesc || 'Payment').slice(0, 13),
  };
}

// --------------------------------------------------------------------------
// Network calls
// --------------------------------------------------------------------------
const tokenCache = new Map<string, { token: string; expiresAt: number }>();

export async function getAccessToken(c: Pick<DarajaConfig, 'env' | 'consumerKey' | 'consumerSecret'>): Promise<string> {
  const key = `${c.env}:${c.consumerKey}`;
  const cached = tokenCache.get(key);
  if (cached && cached.expiresAt > Date.now() + 30_000) return cached.token;
  const auth = Buffer.from(`${c.consumerKey}:${c.consumerSecret}`).toString('base64');
  const res = await fetch(`${darajaBaseUrl(c.env)}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Daraja auth failed (${res.status}). Check consumer key/secret and environment.`);
  const data = JSON.parse(text);
  tokenCache.set(key, { token: data.access_token, expiresAt: Date.now() + Number(data.expires_in || 3599) * 1000 });
  return data.access_token;
}

async function darajaPost(c: DarajaConfig, path: string, body: unknown) {
  const token = await getAccessToken(c);
  const res = await fetch(`${darajaBaseUrl(c.env)}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.errorMessage || data.ResponseDescription || `Daraja request failed (${res.status})`);
  }
  return data;
}

export async function stkPush(c: DarajaConfig, opts: { amount: number; phone: string; accountReference?: string; transactionDesc?: string }) {
  const payload = buildStkPayload(c, opts);
  const data = await darajaPost(c, '/mpesa/stkpush/v1/processrequest', payload);
  if (String(data.ResponseCode) !== '0') throw new Error(data.ResponseDescription || 'STK push was rejected');
  return { checkoutRequestId: data.CheckoutRequestID as string, merchantRequestId: data.MerchantRequestID as string, phone: payload.PhoneNumber };
}

export async function stkQuery(c: DarajaConfig, checkoutRequestId: string) {
  const timestamp = darajaTimestamp();
  return darajaPost(c, '/mpesa/stkpushquery/v1/query', {
    BusinessShortCode: c.shortcode,
    Password: stkPassword(c.shortcode, c.passkey, timestamp),
    Timestamp: timestamp,
    CheckoutRequestID: checkoutRequestId,
  });
}

export async function registerC2bUrls(c: DarajaConfig, confirmationUrl: string, validationUrl: string) {
  return darajaPost(c, c.env === 'production' ? '/mpesa/c2b/v2/registerurl' : '/mpesa/c2b/v1/registerurl', {
    ShortCode: c.shortcode,
    ResponseType: 'Completed',
    ConfirmationURL: confirmationUrl,
    ValidationURL: validationUrl,
  });
}

/** Parse the STK callback body into a flat result. */
export function parseStkCallback(body: any) {
  const cb = body?.Body?.stkCallback;
  if (!cb) return null;
  const items: any[] = cb.CallbackMetadata?.Item || [];
  const get = (n: string) => items.find((i) => i.Name === n)?.Value;
  return {
    merchantRequestId: String(cb.MerchantRequestID || ''),
    checkoutRequestId: String(cb.CheckoutRequestID || ''),
    resultCode: Number(cb.ResultCode),
    resultDesc: String(cb.ResultDesc || ''),
    amount: get('Amount') != null ? Number(get('Amount')) : null,
    receiptNo: get('MpesaReceiptNumber') ? String(get('MpesaReceiptNumber')) : null,
    phone: get('PhoneNumber') ? String(get('PhoneNumber')) : null,
  };
}

/** Public base URL used to build callback URLs. Safaricom rejects URLs containing "mpesa"/"safaricom". */
export function publicBaseUrl() {
  return (process.env.PUBLIC_BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
}

export function shopCallbackUrls(shopNumber: string) {
  const base = publicBaseUrl();
  return {
    stk: `${base}/api/pay/stk/${shopNumber}`,
    c2bConfirmation: `${base}/api/pay/c2b/confirmation/${shopNumber}`,
    c2bValidation: `${base}/api/pay/c2b/validation/${shopNumber}`,
  };
}

export function platformCallbackUrls() {
  const base = publicBaseUrl();
  return {
    stk: `${base}/api/pay/platform/stk`,
    c2bConfirmation: `${base}/api/pay/platform/c2b/confirmation`,
    c2bValidation: `${base}/api/pay/platform/c2b/validation`,
  };
}

/** Platform (app owner) Daraja config from environment. Returns null if not fully configured. */
export function platformConfig(): DarajaConfig | null {
  const e = process.env;
  const c: DarajaConfig = {
    env: e.PLATFORM_MPESA_ENV === 'production' ? 'production' : 'sandbox',
    shortcodeType: e.PLATFORM_MPESA_SHORTCODE_TYPE === 'paybill' ? 'paybill' : 'till',
    shortcode: e.PLATFORM_MPESA_SHORTCODE || '',
    tillNumber: e.PLATFORM_MPESA_TILL_NUMBER || '',
    consumerKey: e.PLATFORM_MPESA_CONSUMER_KEY || '',
    consumerSecret: e.PLATFORM_MPESA_CONSUMER_SECRET || '',
    passkey: e.PLATFORM_MPESA_PASSKEY || '',
    callbackUrl: platformCallbackUrls().stk,
  };
  if (!c.shortcode || !c.consumerKey || !c.consumerSecret || !c.passkey) return null;
  if (validateConfigShape(c)) return null;
  return c;
}
