import { Router } from 'express';
import crypto from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { paymentConnections, auditLogs } from '../db/schema.ts';
import { AuthRequest, requireRole } from '../middleware/auth.ts';
import { encryptSecret } from './secret-box.ts';
import { ai } from './gemini.ts';

const uid = () => crypto.randomUUID();
export const increment3Router = Router();

// Payment destinations belong to the authenticated business. No account details or secrets
// are returned by GET; Pochi/bank API activation is provider/partner dependent.
increment3Router.get('/payment-connections', requireRole(['OWNER', 'MANAGER']), async (req: AuthRequest, res) => {
  const rows = await db.select().from(paymentConnections).where(eq(paymentConnections.businessId, req.user!.businessId));
  res.json(rows.map(({ id, channel, provider, displayName, status, createdAt, updatedAt }) => ({ id, channel, provider, displayName, status, createdAt, updatedAt })));
});

increment3Router.post('/payment-connections', requireRole(['OWNER']), async (req: AuthRequest, res) => {
  const { channel, provider, displayName, destination } = req.body || {};
  const ch = String(channel || '').toUpperCase();
  if (!['POCHI', 'BANK'].includes(ch)) return res.status(400).json({ error: 'Use the existing Daraja setup for M-Pesa Till/Paybill. This form accepts Pochi or bank destinations.' });
  if (!String(provider || '').trim() || !String(displayName || '').trim() || !String(destination || '').trim()) return res.status(400).json({ error: 'Provider, account label and destination details are required.' });
  if (String(destination).length > 1000) return res.status(400).json({ error: 'Destination details are too long.' });
  const id = uid();
  const status = 'MANUAL_RECONCILIATION';
  await db.insert(paymentConnections).values({
    id, businessId: req.user!.businessId, channel: ch, provider: String(provider).trim().slice(0, 80),
    displayName: String(displayName).trim().slice(0, 100), destinationEnc: encryptSecret(String(destination).trim()), status,
  });
  try { await db.insert(auditLogs).values({ id: uid(), businessId: req.user!.businessId, userId: req.user!.userId, userName: req.user!.name, userRole: req.user!.role, action: 'PAYMENT_DESTINATION_ADDED', entityType: 'PAYMENT_CONNECTION', entityId: id, details: { channel: ch, provider: String(provider).slice(0,80), status }, ipAddress: req.ip }); } catch {}
  res.status(201).json({ id, channel: ch, provider, displayName, status, note: 'Destination saved securely. Automated Pochi/bank API collection is not activated by this record; reconcile incoming transfers until your provider issues API access.' });
});

increment3Router.delete('/payment-connections/:id', requireRole(['OWNER']), async (req: AuthRequest, res) => {
  const deleted = await db.delete(paymentConnections).where(and(eq(paymentConnections.id, req.params.id), eq(paymentConnections.businessId, req.user!.businessId))).returning({ id: paymentConnections.id });
  if (!deleted.length) return res.status(404).json({ error: 'Payment destination not found.' });
  res.json({ ok: true });
});

// Image recognition is advisory only. It never creates products or changes stock.
increment3Router.post('/products/recognize', requireRole(['OWNER', 'MANAGER']), async (req: AuthRequest, res) => {
  const { imageBase64, mimeType } = req.body || {};
  if (!ai) return res.status(503).json({ error: 'Product recognition is unavailable until GEMINI_API_KEY is configured on the backend.' });
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) return res.status(400).json({ error: 'Upload a JPEG, PNG or WebP image.' });
  if (typeof imageBase64 !== 'string' || imageBase64.length < 100 || imageBase64.length > 7_000_000) return res.status(400).json({ error: 'Image is missing or exceeds the 5 MB limit.' });
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: [{ inlineData: { mimeType, data: imageBase64.replace(/^data:image\/[a-zA-Z]+;base64,/, '') } }, { text: 'You are identifying real packaged retail goods from the product FRONT/FACE and packaging, not relying on barcodes. Read visible brand, exact product name, variant/flavour, net size/weight/volume, category and likely retail unit. Return ONLY JSON: {"items":[{"name":"...","brand":"...","variant":"...","size":"...","category":"...","barcode":"","baseUnit":"packet","packaging":{"innerUnit":"packet","unitsPerOuter":0,"outerUnit":"carton"},"confidence":0.0,"uncertainFields":[]} ]}. Do not infer facts that are not visible; use empty strings or 0 when uncertain. Barcode is optional supporting data only. Return at most 8 products. Set confidence from 0 to 1. For milk and similar goods, use packet as baseUnit and carton as outerUnit only when the pack count is visible or reliably stated; otherwise set unitsPerOuter to 0 and ask the user to configure it.' }],
      config: { temperature: 0.1 },
    });
    const raw = (response.text || '').replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(raw);
    const items = Array.isArray(parsed.items) ? parsed.items.slice(0, 8).map((x: any) => ({
      name: String(x.name || '').slice(0, 120), brand: String(x.brand || '').slice(0, 80), size: String(x.size || '').slice(0, 40),
      category: String(x.category || 'General').slice(0, 60), barcode: String(x.barcode || '').slice(0, 40),
      variant: String(x.variant || '').slice(0, 80), baseUnit: String(x.baseUnit || 'unit').slice(0, 30),
      packaging: { innerUnit: String(x.packaging?.innerUnit || x.baseUnit || 'unit').slice(0, 30), unitsPerOuter: Math.max(0, Math.min(10000, Number(x.packaging?.unitsPerOuter) || 0)), outerUnit: String(x.packaging?.outerUnit || 'carton').slice(0, 30) },
      uncertainFields: Array.isArray(x.uncertainFields) ? x.uncertainFields.slice(0, 10).map((v: any) => String(v).slice(0, 50)) : [],
      confidence: Math.max(0, Math.min(1, Number(x.confidence) || 0)),
    })) : [];
    res.json({ items, requiresUserConfirmation: true, notice: 'AI suggestions may be inaccurate. Verify product details before saving; no stock or product records were changed.' });
  } catch (error) {
    console.error('Product recognition failed:', error);
    res.status(502).json({ error: 'Could not recognize products in this image. Try a clearer photo.' });
  }
});
