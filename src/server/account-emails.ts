// Server-only: independently hosted Express backend uses its own Brevo credentials.
export interface AccountEmailData {
  email: string; name: string; shopName: string; location: string; phone: string;
  plan: string; months: number; amount: number; receipt: string; invoiceId: string; expiresAt: string;
}
const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const money = (amount: number) => `KES ${amount.toLocaleString('en-KE', { minimumFractionDigits: 2 })}`;
const date = (value: string) => new Date(value).toLocaleDateString('en-KE', { year: 'numeric', month: 'long', day: 'numeric' });
const frame = (title: string, content: string) => `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Arial,sans-serif;color:#10221e"><div style="max-width:600px;margin:auto;padding:40px 24px"><h2 style="color:#087f68">Duka Chapchap</h2><h1 style="font-size:26px">${escape(title)}</h1>${content}<hr style="border:0;border-top:1px solid #dfe8e4;margin:32px 0"><p style="color:#61716d;font-size:12px">Duka Chapchap · info@dukachap.co.ke</p></div></body></html>`;

export function invoiceHtml(data: AccountEmailData): string {
  return frame('Paid subscription invoice', `<p><strong>Invoice:</strong> ${escape(data.invoiceId)}<br><strong>M-Pesa receipt:</strong> ${escape(data.receipt)}<br><strong>Status:</strong> PAID</p><p><strong>Bill to</strong><br>${escape(data.name)}<br>${escape(data.shopName)}<br>${escape(data.location)}<br>${escape(data.email)}</p><table style="width:100%;border-collapse:collapse"><tr style="background:#e5f6f1"><th style="padding:14px;text-align:left">Description</th><th style="padding:14px;text-align:right">Amount</th></tr><tr><td style="padding:18px 14px">${escape(data.plan)} subscription · ${data.months} month(s)</td><td style="padding:18px 14px;text-align:right">${money(data.amount)}</td></tr><tr><td style="border-top:1px solid #dfe8e4;padding:14px"><strong>Total paid</strong></td><td style="border-top:1px solid #dfe8e4;padding:14px;text-align:right"><strong>${money(data.amount)}</strong></td></tr></table><p>Subscription valid until ${escape(date(data.expiresAt))}.</p><p>Thank you for choosing Duka Chapchap.</p>`);
}

async function send(to: string, subject: string, htmlContent: string, eventId: string) {
  const key = process.env.BREVO_API_KEY;
  if (!key) throw new Error('BREVO_API_KEY is not configured on the backend.');
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST', headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'Duka Chapchap', email: process.env.BREVO_SENDER_EMAIL || 'info@dukachap.co.ke' }, to: [{ email: to }], subject, htmlContent, headers: { idempotencyKey: eventId } }),
  });
  if (!response.ok) { const body = await response.text(); console.error(`Brevo [${response.status}]: ${body}`); throw new Error(`Brevo email failed (${response.status}).`); }
  return response.json();
}

export async function sendAccountEmails(data: AccountEmailData) {
  const results = await Promise.allSettled([
    send(data.email, 'Welcome to Duka Chapchap', frame('Karibu, ' + data.name, `<p>Your shop <strong>${escape(data.shopName)}</strong> is ready.</p><p>Your ${escape(data.plan)} subscription is active until ${escape(date(data.expiresAt))}. Sign in using your email and the password you chose.</p>`), `${data.invoiceId}-welcome`),
    send(data.email, `Duka Chapchap invoice ${data.invoiceId}`, invoiceHtml(data), `${data.invoiceId}-invoice`),
    send(process.env.PLATFORM_OWNER_EMAIL || 'jasonelshaddai@gmail.com', 'New paid shop: ' + data.shopName, frame('New shop registered', `<p>${escape(data.name)} registered <strong>${escape(data.shopName)}</strong>.</p><p>Email: ${escape(data.email)}<br>Mobile: ${escape(data.phone)}<br>Location: ${escape(data.location)}</p><p>Package: ${escape(data.plan)}<br>Paid: ${money(data.amount)}<br>Receipt: ${escape(data.receipt)}</p>`), `${data.invoiceId}-owner`),
  ]);
  results.forEach(result => { if (result.status === 'rejected') console.error('Account email delivery failed:', result.reason.message); });
  return results.every(result => result.status === 'fulfilled');
}