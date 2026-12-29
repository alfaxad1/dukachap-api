import { Router, Request, Response, NextFunction } from "express";
import {
  requireAuth,
  requireRole,
  rateLimitAuth,
  generateJwtToken,
  AuthRequest,
} from "../middleware/auth.ts";
import {
  getBusinessById,
  updateBusiness,
  getStaffByBusiness,
  findUserByEmail,
  findUserById,
  compareCredential,
  hashCredential,
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  adjustStock,
  deleteProduct,
  getCustomers,
  getCustomerById,
  createCustomer,
  recordRepayment,
  getCustomerLedger,
  getSales,
  processSaleTransaction,
  getExpenses,
  createExpense,
  getInvoices,
  createInvoice,
  getMpesaTransactions,
  recordMpesaTransaction,
  getAnalyticsSummary,
  recordAuditLog,
} from "./db-service.ts";
import { db } from "../db/index.ts";
import { businesses, users, auditLogs, mpesaTransactions } from "../db/schema.ts";
import { eq, desc, and } from "drizzle-orm";
import crypto from "crypto";
import { adminAuth } from "../lib/firebase-admin.ts";
import { mpesaPublicRouter, mpesaProtectedRouter } from "./mpesa-routes.ts";
import { onboardingRouter } from "./onboarding-routes.ts";
import { increment3Router } from './increment3-routes.ts';
import { ai } from './gemini.ts';

export const apiRouter = Router();

// ===========================================================================
// PUBLIC ALLOWLISTED ENDPOINTS
// ===========================================================================

// Health check
apiRouter.get("/health", (_req: Request, res: Response) => {
  res.json({
    status: "ok",
    service: "Duka Chapchap SME OS",
    database: "PostgreSQL Cloud SQL",
    timestamp: new Date().toISOString(),
  });
});

// Authentication: Email/Password Login
apiRouter.post("/auth/login", rateLimitAuth(15, 60), async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }
    const user = await findUserByEmail(email);
    if (!user || !user.isActive) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    if (!user.passwordHash) {
      return res
        .status(401)
        .json({ error: "Account has no password configured. Please use PIN or Google Sign-In." });
    }

    const isValid = await compareCredential(password, user.passwordHash);
    if (!isValid) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const business = await getBusinessById(user.businessId);
    if (!business) return res.status(403).json({ error: "Shop account not found." });
    const token = generateJwtToken({
      userId: user.id,
      businessId: user.businessId,
      email: user.email,
      name: user.name,
      role: user.role as any,
    });

    res.json({
      token,
      user: {
        id: user.id,
        businessId: user.businessId,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
      },
      business,
    });
  } catch (err: any) {
    console.error("[Auth] Login error:", err);
    res.status(500).json({ error: "Internal server error during login" });
  }
});

// Authentication: PIN Login (for quick POS cashier / manager access)
apiRouter.post("/auth/pin-login", rateLimitAuth(20, 60), async (req: Request, res: Response) => {
  try {
    const { staffId, email, pin, businessId = "biz-001" } = req.body;
    if (!pin) {
      return res.status(400).json({ error: "PIN is required" });
    }

    let user = null;
    if (staffId) {
      user = await findUserById(staffId);
    } else if (email) {
      user = await findUserByEmail(email);
    } else {
      // Find matching user with this PIN in the specified business
      const staffList = await db.select().from(users).where(eq(users.businessId, businessId));
      for (const s of staffList) {
        if (s.pinHash && (await compareCredential(pin, s.pinHash))) {
          user = s;
          break;
        }
      }
    }

    if (!user || !user.isActive) {
      return res.status(401).json({ error: "Invalid PIN or user account not found" });
    }

    if (staffId || email) {
      if (!user.pinHash || !(await compareCredential(pin, user.pinHash))) {
        return res.status(401).json({ error: "Invalid PIN" });
      }
    }

    const business = await getBusinessById(user.businessId);
    const token = generateJwtToken({
      userId: user.id,
      businessId: user.businessId,
      email: user.email,
      name: user.name,
      role: user.role as any,
    });

    res.json({
      token,
      user: {
        id: user.id,
        businessId: user.businessId,
        name: user.name,
        email: user.email,
        role: user.role,
        phone: user.phone,
      },
      business,
    });
  } catch (err: any) {
    console.error("[Auth] PIN login error:", err);
    res.status(500).json({ error: "Internal server error during PIN login" });
  }
});

// Authentication: Google Sign-In with Firebase ID Token
apiRouter.post("/auth/google", rateLimitAuth(15, 60), async (req: Request, res: Response) => {
  try {
    const { idToken, businessName, town } = req.body;
    if (!idToken) {
      return res.status(400).json({ error: "Firebase ID Token is required" });
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    let user = await db.select().from(users).where(eq(users.firebaseUid, decoded.uid)).limit(1);

    if (user.length === 0 && decoded.email) {
      user = await db
        .select()
        .from(users)
        .where(eq(users.email, decoded.email.toLowerCase()))
        .limit(1);
    }

    let activeUser = user[0];

    // If user does not exist, provision a new business and register user as OWNER
    if (!activeUser) {
      return res
        .status(403)
        .json({ error: "Choose and pay for a package before creating an account." });
    } else if (!activeUser.firebaseUid) {
      // Link Firebase UID to existing user
      await db.update(users).set({ firebaseUid: decoded.uid }).where(eq(users.id, activeUser.id));
    }

    if (!activeUser.isActive || !decoded.email_verified)
      return res
        .status(403)
        .json({ error: "An active account with a verified Google email is required." });

    const business = await getBusinessById(activeUser.businessId);
    const token = generateJwtToken({
      userId: activeUser.id,
      businessId: activeUser.businessId,
      email: activeUser.email,
      name: activeUser.name,
      role: activeUser.role as any,
    });

    res.json({
      token,
      user: {
        id: activeUser.id,
        businessId: activeUser.businessId,
        name: activeUser.name,
        email: activeUser.email,
        role: activeUser.role,
        phone: activeUser.phone,
      },
      business,
    });
  } catch (err: any) {
    console.error("[Auth] Google sign-in error:", err);
    res.status(401).json({ error: "Google authentication failed or token invalid" });
  }
});

apiRouter.use(onboardingRouter);

// Demo access helper for local development only. Never issue seeded-owner tokens in production.
apiRouter.get("/auth/demo-token", async (_req: Request, res: Response) => {
  if (process.env.NODE_ENV === "production" || process.env.ENABLE_DEMO_TOKEN !== "true") {
    return res.status(404).json({ error: "Not found" });
  }
  try {
    const ownerUser = await findUserById("usr-1");
    if (!ownerUser) {
      return res.status(404).json({ error: "Demo user not seeded" });
    }

    const business = await getBusinessById(ownerUser.businessId);
    const token = generateJwtToken({
      userId: ownerUser.id,
      businessId: ownerUser.businessId,
      email: ownerUser.email,
      name: ownerUser.name,
      role: ownerUser.role as any,
    });

    res.json({
      token,
      user: {
        id: ownerUser.id,
        businessId: ownerUser.businessId,
        name: ownerUser.name,
        email: ownerUser.email,
        role: ownerUser.role,
        phone: ownerUser.phone,
      },
      business,
    });
  } catch (err) {
    res.status(500).json({ error: "Failed to generate demo token" });
  }
});

// Public Safaricom callbacks (shop + platform)
apiRouter.use(mpesaPublicRouter);

// ===========================================================================
// PROTECTED API ENDPOINTS (requireAuth is enforced by default)
// ===========================================================================

apiRouter.use(requireAuth);
apiRouter.use(mpesaProtectedRouter);
apiRouter.use(increment3Router);

// ---------------------------------------------------------------------------
// Multilingual preferences and on-demand translation
// ---------------------------------------------------------------------------
const SUPPORTED_LOCALE_PATTERN = /^[a-z]{2,3}(?:-[A-Z]{2})?$/;
const translationCache = new Map<string, string[]>();

apiRouter.get("/me/language", async (req: AuthRequest, res: Response) => {
  const [user] = await db.select({ language: users.preferredLanguage }).from(users).where(eq(users.id, req.user!.userId)).limit(1);
  res.json({ language: user?.language || 'en' });
});

apiRouter.put("/me/language", async (req: AuthRequest, res: Response) => {
  const language = String(req.body?.language || '');
  if (!SUPPORTED_LOCALE_PATTERN.test(language) || language.length > 12) {
    return res.status(400).json({ error: 'A valid language code is required.' });
  }
  await db.update(users).set({ preferredLanguage: language, updatedAt: new Date() }).where(eq(users.id, req.user!.userId));
  res.json({ success: true, language });
});

apiRouter.post("/me/translate", async (req: AuthRequest, res: Response) => {
  try {
    const targetLanguage = String(req.body?.targetLanguage || '');
    const texts = req.body?.texts;
    if (!SUPPORTED_LOCALE_PATTERN.test(targetLanguage) || targetLanguage.length > 12) {
      return res.status(400).json({ error: 'A valid target language code is required.' });
    }
    if (!Array.isArray(texts) || texts.length < 1 || texts.length > 30 || texts.some((v: unknown) => typeof v !== 'string' || v.length > 2000)) {
      return res.status(400).json({ error: 'Provide between 1 and 30 text strings, each up to 2,000 characters.' });
    }
    if (texts.join('').length > 12000) return res.status(413).json({ error: 'Translation request is too large.' });
    if (targetLanguage === 'en') return res.json({ translations: texts });
    const cacheKey = `${targetLanguage}:${JSON.stringify(texts)}`;
    const cached = translationCache.get(cacheKey);
    if (cached) return res.json({ translations: cached, cached: true });
    if (!ai) return res.status(503).json({ error: 'Live translation is not configured. Set GEMINI_API_KEY on the backend.' });
    let languageName = targetLanguage;
    try { languageName = new Intl.DisplayNames([targetLanguage], { type: 'language' }).of(targetLanguage) || targetLanguage; } catch { /* use the language code when Intl has no display name */ }
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: `Translate each input string into ${languageName} (${targetLanguage}). Preserve meaning, numbers, product codes, placeholders like {{name}}, HTML tags, and JSON array order. Return ONLY a valid JSON array of translated strings. Input: ${JSON.stringify(texts)}`,
      config: { temperature: 0.1, responseMimeType: 'application/json' },
    });
    const parsed = JSON.parse(response.text || '[]');
    if (!Array.isArray(parsed) || parsed.length !== texts.length || parsed.some((v: unknown) => typeof v !== 'string')) {
      return res.status(502).json({ error: 'Translation provider returned an invalid response.' });
    }
    if (translationCache.size > 500) translationCache.clear();
    translationCache.set(cacheKey, parsed);
    res.json({ translations: parsed, cached: false });
  } catch (err: any) {
    console.error('[i18n] Translation error:', err);
    res.status(502).json({ error: 'Translation is temporarily unavailable.' });
  }
});

// ---------------------------------------------------------------------------
// Auth / Session Info & Staff Switching
// ---------------------------------------------------------------------------

// Current Authenticated Identity
apiRouter.get("/auth/me", async (req: AuthRequest, res: Response) => {
  const user = req.user!;
  const business = await getBusinessById(user.businessId);
  res.json({
    user,
    business,
  });
});

// List staff members in the authenticated business
apiRouter.get("/auth/staff", async (req: AuthRequest, res: Response) => {
  const staff = await getStaffByBusiness(req.user!.businessId);
  res.json(staff);
});

// Server-Verified Staff Switch (requires valid PIN for target user)
apiRouter.post(
  "/auth/switch-staff",
  rateLimitAuth(20, 60),
  async (req: AuthRequest, res: Response) => {
    try {
      const { targetUserId, pin } = req.body;
      if (!targetUserId || !pin) {
        return res.status(400).json({ error: "targetUserId and pin are required" });
      }

      const targetUser = await findUserById(targetUserId);
      if (!targetUser || targetUser.businessId !== req.user!.businessId || !targetUser.isActive) {
        return res.status(404).json({ error: "Target staff member not found in your business" });
      }

      if (!targetUser.pinHash || !(await compareCredential(pin, targetUser.pinHash))) {
        return res.status(401).json({ error: "Incorrect PIN for this staff member" });
      }

      // Generate new JWT with the target user's server-enforced role
      const token = generateJwtToken({
        userId: targetUser.id,
        businessId: targetUser.businessId,
        email: targetUser.email,
        name: targetUser.name,
        role: targetUser.role as any,
      });

      await recordAuditLog(
        req.user!.businessId,
        targetUser.id,
        targetUser.name,
        targetUser.role,
        "STAFF_SWITCH",
        "USER",
        targetUser.id,
        { previousUser: req.user!.name, newUser: targetUser.name, newRole: targetUser.role },
      );

      res.json({
        token,
        user: {
          id: targetUser.id,
          businessId: targetUser.businessId,
          name: targetUser.name,
          email: targetUser.email,
          role: targetUser.role,
          phone: targetUser.phone,
        },
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Staff switch failed" });
    }
  },
);

// ---------------------------------------------------------------------------
// Products API (Scoped to req.user.businessId)
// ---------------------------------------------------------------------------

// Read products (All roles: CASHIER, MANAGER, OWNER)
apiRouter.get("/products", async (req: AuthRequest, res: Response) => {
  try {
    const prods = await getProducts(req.user!.businessId);
    res.json(prods);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch products" });
  }
});

// Create product (Only MANAGER and OWNER)
apiRouter.post(
  "/products",
  requireRole(["OWNER", "MANAGER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const {
        name,
        sku,
        costPrice,
        sellingPrice,
        stock,
        category,
        unit,
        minStockAlert,
        barcode,
        wholesalePrice,
        imageUrl,
      } = req.body;
      if (!name || !sku || sellingPrice === undefined || stock === undefined) {
        return res.status(400).json({ error: "name, sku, sellingPrice, and stock are required" });
      }

      const prod = await createProduct(
        req.user!.businessId,
        {
          name,
          sku,
          category: category || "General",
          barcode: barcode || "",
          costPrice: Number(costPrice) || 0,
          sellingPrice: Number(sellingPrice),
          wholesalePrice: wholesalePrice ? Number(wholesalePrice) : undefined,
          stock: Number(stock),
          minStockAlert: minStockAlert !== undefined ? Number(minStockAlert) : 5,
          unit: unit || "pcs",
          imageUrl,
        },
        req.user!.userId,
        req.user!.name,
        req.user!.role,
      );

      res.status(201).json(prod);
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to create product" });
    }
  },
);

// Update product (Only MANAGER and OWNER)
apiRouter.put(
  "/products/:id",
  requireRole(["OWNER", "MANAGER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const updated = await updateProduct(
        req.user!.businessId,
        id,
        req.body,
        req.user!.userId,
        req.user!.name,
        req.user!.role,
      );
      res.json(updated);
    } catch (err: any) {
      res
        .status(err.message.includes("not found") ? 404 : 500)
        .json({ error: err.message || "Failed to update product" });
    }
  },
);

// Adjust stock (Only MANAGER and OWNER)
apiRouter.post(
  "/products/:id/adjust-stock",
  requireRole(["OWNER", "MANAGER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { delta } = req.body;
      if (delta === undefined || typeof delta !== "number") {
        return res.status(400).json({ error: "delta (number) is required" });
      }

      const updated = await adjustStock(
        req.user!.businessId,
        id,
        delta,
        req.user!.userId,
        req.user!.name,
        req.user!.role,
      );
      res.json(updated);
    } catch (err: any) {
      res
        .status(err.message.includes("not found") ? 404 : 500)
        .json({ error: err.message || "Failed to adjust stock" });
    }
  },
);

// Delete product (Only OWNER)
apiRouter.delete(
  "/products/:id",
  requireRole(["OWNER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const { id } = req.params;
      const success = await deleteProduct(
        req.user!.businessId,
        id,
        req.user!.userId,
        req.user!.name,
        req.user!.role,
      );
      if (!success) {
        return res.status(404).json({ error: "Product not found in this shop" });
      }
      res.json({ success: true, message: "Product deleted" });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to delete product" });
    }
  },
);

// ---------------------------------------------------------------------------
// Customers API (Scoped to req.user.businessId)
// ---------------------------------------------------------------------------

apiRouter.get("/customers", async (req: AuthRequest, res: Response) => {
  try {
    const custs = await getCustomers(req.user!.businessId);
    res.json(custs);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch customers" });
  }
});

apiRouter.post("/customers", async (req: AuthRequest, res: Response) => {
  try {
    const { name, phone, estate, nationalId, creditLimit, notes } = req.body;
    if (!name || !phone) {
      return res.status(400).json({ error: "Customer name and phone are required" });
    }

    const cust = await createCustomer(
      req.user!.businessId,
      {
        name,
        phone,
        estate,
        nationalId,
        creditLimit: creditLimit ? Number(creditLimit) : 0,
        notes,
      },
      req.user!.userId,
      req.user!.name,
      req.user!.role,
    );

    res.status(201).json(cust);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to create customer" });
  }
});

// Customer Repayment (Debtor Ledger)
apiRouter.post("/customers/:id/repay", async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { amount, paymentMethod = "CASH", mpesaReceipt, notes } = req.body;

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ error: "Valid positive repayment amount is required" });
    }

    const result = await recordRepayment(
      req.user!.businessId,
      id,
      Number(amount),
      paymentMethod,
      mpesaReceipt,
      notes,
      req.user!.userId,
      req.user!.name,
      req.user!.role,
    );

    res.json(result);
  } catch (err: any) {
    res
      .status(err.message.includes("not found") ? 404 : 500)
      .json({ error: err.message || "Repayment failed" });
  }
});

// Alias for repayment endpoint
apiRouter.post("/customers/:id/payments", async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { amount, paymentMethod = "CASH", mpesaReceipt, notes } = req.body;

    if (!amount || Number(amount) <= 0) {
      return res.status(400).json({ error: "Valid positive repayment amount is required" });
    }

    const result = await recordRepayment(
      req.user!.businessId,
      id,
      Number(amount),
      paymentMethod,
      mpesaReceipt,
      notes,
      req.user!.userId,
      req.user!.name,
      req.user!.role,
    );

    res.json(result.ledgerEntry);
  } catch (err: any) {
    res
      .status(err.message.includes("not found") ? 404 : 500)
      .json({ error: err.message || "Repayment failed" });
  }
});

// Customer Ledger History
apiRouter.get("/customers/:id/ledger", async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const entries = await getCustomerLedger(req.user!.businessId, id);
    res.json(entries);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch ledger" });
  }
});

// ---------------------------------------------------------------------------
// Sales & Checkout API (Atomic Database Transaction & Idempotency)
// ---------------------------------------------------------------------------

apiRouter.get("/sales", async (req: AuthRequest, res: Response) => {
  try {
    const salesList = await getSales(req.user!.businessId);
    res.json(salesList);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch sales" });
  }
});

apiRouter.post("/sales", async (req: AuthRequest, res: Response) => {
  try {
    const {
      idempotencyKey,
      items,
      subtotal,
      discount = 0,
      tax = 0,
      total,
      payment,
      customerId,
      customerName,
      isOffline,
    } = req.body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Sale must have at least one item" });
    }
    if (!payment || !payment.method) {
      return res.status(400).json({ error: "Valid payment information is required" });
    }
    if (total === undefined || Number(total) < 0) {
      return res.status(400).json({ error: "Valid non-negative total is required" });
    }

    // Force server-authenticated cashier identity
    const cashierName = req.user!.name;
    const cashierId = req.user!.userId;

    const result = await processSaleTransaction(
      req.user!.businessId,
      {
        idempotencyKey,
        items,
        subtotal: Number(subtotal),
        discount: Number(discount),
        tax: Number(tax),
        total: Number(total),
        payment,
        customerId,
        customerName,
        cashierId,
        cashierName,
        isOffline: Boolean(isOffline),
      },
      req.user!.userId,
      req.user!.name,
      req.user!.role,
    );

    // If duplicate was intercepted via idempotency key, return 200 with duplicate flag
    if (result.isDuplicate) {
      return res.status(200).json({
        ...result.sale,
        _idempotentReplay: true,
      });
    }

    res.status(201).json(result.sale);
  } catch (err: any) {
    console.error("[Sales] Transaction error:", err);
    res.status(400).json({ error: err.message || "Transaction failed" });
  }
});

// Sync offline queued operations with idempotency enforcement
apiRouter.post("/sales/sync-queue", async (req: AuthRequest, res: Response) => {
  try {
    const { queuedSales = [], queuedAdjustments = [] } = req.body;
    const results = {
      syncedSales: [] as any[],
      duplicateSales: [] as any[],
      failedSales: [] as any[],
      syncedAdjustments: [] as any[],
    };

    // 1. Process queued sales
    for (const qSale of queuedSales) {
      try {
        const result = await processSaleTransaction(
          req.user!.businessId,
          {
            ...qSale,
            cashierId: req.user!.userId,
            cashierName: req.user!.name,
            isOffline: true,
          },
          req.user!.userId,
          req.user!.name,
          req.user!.role,
        );

        if (result.isDuplicate) {
          results.duplicateSales.push({
            id: qSale.idempotencyKey || qSale.id,
            receiptNo: result.sale.receiptNo,
          });
        } else {
          results.syncedSales.push(result.sale);
        }
      } catch (err: any) {
        results.failedSales.push({
          id: qSale.idempotencyKey || qSale.id,
          error: err.message || "Sync error",
        });
      }
    }

    // 2. Process queued adjustments
    for (const adj of queuedAdjustments) {
      try {
        const updated = await adjustStock(
          req.user!.businessId,
          adj.productId,
          adj.delta,
          req.user!.userId,
          req.user!.name,
          req.user!.role,
        );
        results.syncedAdjustments.push(updated);
      } catch (err: any) {
        console.warn("[Sync] Adjustment failed:", err);
      }
    }

    res.json(results);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Queue sync failed" });
  }
});

// ---------------------------------------------------------------------------
// Expenses API (Restricted to MANAGER and OWNER)
// ---------------------------------------------------------------------------

apiRouter.get(
  "/expenses",
  requireRole(["OWNER", "MANAGER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const exps = await getExpenses(req.user!.businessId);
      res.json(exps);
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to fetch expenses" });
    }
  },
);

apiRouter.post(
  "/expenses",
  requireRole(["OWNER", "MANAGER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const { title, category, amount, paymentMethod, payee, receiptNo, notes } = req.body;
      if (!title || !category || amount === undefined) {
        return res.status(400).json({ error: "title, category, and amount are required" });
      }

      const exp = await createExpense(
        req.user!.businessId,
        {
          title,
          category,
          amount: Number(amount),
          paymentMethod: paymentMethod || "CASH",
          payee,
          receiptNo,
          notes,
        },
        req.user!.userId,
        req.user!.name,
        req.user!.role,
      );

      res.status(201).json(exp);
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to create expense" });
    }
  },
);

// ---------------------------------------------------------------------------
// Invoices API (Scoped to req.user.businessId)
// ---------------------------------------------------------------------------

apiRouter.get("/invoices", async (req: AuthRequest, res: Response) => {
  try {
    const invs = await getInvoices(req.user!.businessId);
    res.json(invs);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch invoices" });
  }
});

apiRouter.post(
  "/invoices",
  requireRole(["OWNER", "MANAGER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const {
        customerName,
        customerPhone,
        items,
        subtotal,
        tax = 0,
        total,
        dueDate,
        customerEmail,
        customerAddress,
        notes,
      } = req.body;
      if (!customerName || !customerPhone || !items || !total || !dueDate) {
        return res
          .status(400)
          .json({ error: "customerName, customerPhone, items, total, and dueDate are required" });
      }

      const inv = await createInvoice(
        req.user!.businessId,
        {
          customerName,
          customerPhone,
          items,
          subtotal: Number(subtotal),
          tax: Number(tax),
          total: Number(total),
          dueDate,
          status: req.body.status || "DRAFT",
          customerEmail,
          customerAddress,
          notes,
        },
        req.user!.userId,
        req.user!.name,
        req.user!.role,
      );

      res.status(201).json(inv);
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to create invoice" });
    }
  },
);

// ---------------------------------------------------------------------------
// M-Pesa Transactions API (Scoped to req.user.businessId)
// ---------------------------------------------------------------------------

apiRouter.get("/mpesa/transactions", async (req: AuthRequest, res: Response) => {
  try {
    const txs = await getMpesaTransactions(req.user!.businessId);
    res.json(txs);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch mpesa transactions" });
  }
});

// Verify offline M-Pesa transaction code
apiRouter.post("/mpesa/verify-offline", async (req: AuthRequest, res: Response) => {
  try {
    const { receiptNo, amount, phoneNumber } = req.body;
    if (!receiptNo || !amount) {
      return res.status(400).json({ error: "receiptNo and amount are required" });
    }

    // Check if receipt already used
    const existing = await db
      .select()
      .from(mpesaTransactions)
      .where(
        and(
          eq(mpesaTransactions.businessId, req.user!.businessId),
          eq(mpesaTransactions.receiptNo, receiptNo.trim().toUpperCase()),
        ),
      )
      .limit(1);

    if (existing.length > 0) {
      return res.status(400).json({
        error:
          "Duplicate payment reference: This M-Pesa transaction code has already been claimed.",
        existingTransaction: existing[0],
      });
    }

    // Record as unverified offline receipt pending reconciliation
    const txRecord = await recordMpesaTransaction(req.user!.businessId, {
      receiptNo: receiptNo.trim().toUpperCase(),
      phoneNumber: phoneNumber || "0700000000",
      amount: Number(amount),
      accountReference: "OFFLINE_POS",
      status: "PENDING", // Kept pending until verified by Safaricom
      type: "OFFLINE_MANUAL",
      isVerified: false,
    });

    res.json({
      status: "PENDING_VERIFICATION",
      message: "Offline transaction logged. Awaiting Safaricom reconciliation.",
      transaction: txRecord,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to verify offline receipt" });
  }
});

// ---------------------------------------------------------------------------
// Business Settings & Subscription (Restricted to OWNER for updates)
// ---------------------------------------------------------------------------

// Read settings (All staff can read shop name, till number, etc.)
apiRouter.get("/settings", async (req: AuthRequest, res: Response) => {
  try {
    const settings = await getBusinessById(req.user!.businessId);
    if (!settings) {
      return res.status(404).json({ error: "Business not found" });
    }
    res.json(settings);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch settings" });
  }
});

// Update settings (Only OWNER can change settings or billing)
apiRouter.put("/settings", requireRole(["OWNER"]), async (req: AuthRequest, res: Response) => {
  try {
    const allowed = [
      "name",
      "tagline",
      "tillNumber",
      "paybillNumber",
      "accountNumber",
      "bankName",
      "bankAccountName",
      "preferredPaymentMethod",
      "phone",
      "email",
      "address",
      "town",
      "kraPin",
      "vatRegistered",
      "vatRate",
      "currency",
      "receiptFooterMessage",
    ];
    const incoming = req.body && typeof req.body === "object" ? req.body : {};
    const unknown = Object.keys(incoming).filter((key) => !allowed.includes(key));
    if (unknown.length)
      return res
        .status(400)
        .json({ error: `Unsupported or restricted settings fields: ${unknown.join(", ")}` });
    if (
      incoming.preferredPaymentMethod &&
      !["MPESA_TILL", "MPESA_PAYBILL", "BANK_TRANSFER"].includes(incoming.preferredPaymentMethod)
    )
      return res.status(400).json({ error: "Invalid preferredPaymentMethod" });
    const updated = await updateBusiness(
      req.user!.businessId,
      incoming,
      req.user!.userId,
      req.user!.name,
      req.user!.role,
    );
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to update settings" });
  }
});

// ---------------------------------------------------------------------------
// Analytics & Financial Reports (Restricted to MANAGER and OWNER)
// ---------------------------------------------------------------------------

apiRouter.get(
  "/analytics",
  requireRole(["OWNER", "MANAGER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const summary = await getAnalyticsSummary(req.user!.businessId);
      res.json(summary);
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to compute analytics" });
    }
  },
);

// ---------------------------------------------------------------------------
// Audit Logs (Restricted to OWNER)
// ---------------------------------------------------------------------------

apiRouter.get("/audit-logs", requireRole(["OWNER"]), async (req: AuthRequest, res: Response) => {
  try {
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.businessId, req.user!.businessId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(100);

    res.json(logs);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch audit logs" });
  }
});

// ---------------------------------------------------------------------------
// Multi-Tenant Production Backup & Restore (Restricted to OWNER)
// ---------------------------------------------------------------------------

apiRouter.get("/backup", requireRole(["OWNER"]), async (req: AuthRequest, res: Response) => {
  try {
    const businessId = req.user!.businessId;
    const [biz, prods, custs, sls, exps, invs, mpesa] = await Promise.all([
      getBusinessById(businessId),
      getProducts(businessId),
      getCustomers(businessId),
      getSales(businessId),
      getExpenses(businessId),
      getInvoices(businessId),
      getMpesaTransactions(businessId),
    ]);

    const backupPayload = {
      version: "1.0.0",
      exportedAt: new Date().toISOString(),
      businessId,
      business: biz,
      products: prods,
      customers: custs,
      sales: sls,
      expenses: exps,
      invoices: invs,
      mpesaTransactions: mpesa,
    };

    res.setHeader("Content-Type", "application/json");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=duka_backup_${businessId}_${Date.now()}.json`,
    );
    res.json(backupPayload);
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Backup failed" });
  }
});

// Alias for analytics summary
apiRouter.get(
  "/analytics/summary",
  requireRole(["OWNER", "MANAGER"]),
  async (req: AuthRequest, res: Response) => {
    try {
      const summary = await getAnalyticsSummary(req.user!.businessId);
      res.json(summary);
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to compute analytics" });
    }
  },
);

// Restore backup (Owner only)
apiRouter.post("/restore", requireRole(["OWNER"]), async (req: AuthRequest, res: Response) => {
  try {
    const { products: backupProducts, customers: backupCustomers } = req.body;
    const businessId = req.user!.businessId;

    if (!Array.isArray(backupProducts)) {
      return res.status(400).json({ error: "Invalid backup: products list is required" });
    }

    let restoredProds = 0;
    for (const p of backupProducts) {
      if (p.name && p.sku) {
        await createProduct(businessId, p, req.user!.userId, req.user!.name, req.user!.role);
        restoredProds++;
      }
    }

    let restoredCusts = 0;
    if (Array.isArray(backupCustomers)) {
      for (const c of backupCustomers) {
        if (c.name && c.phone) {
          await createCustomer(businessId, c, req.user!.userId, req.user!.name, req.user!.role);
          restoredCusts++;
        }
      }
    }

    res.json({
      success: true,
      message: `Restored ${restoredProds} products and ${restoredCusts} customers for business ${businessId}.`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Restore failed" });
  }
});

// Duka Copilot SME advisor
apiRouter.post("/copilot/chat", async (req: AuthRequest, res: Response) => {
  try {
    const { prompt } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    const business = await getBusinessById(req.user!.businessId);
    const prods = await getProducts(req.user!.businessId);
    const lowStock = prods.filter((p) => p.stock <= p.minStockAlert);

    let answer = `Habari ${req.user!.name}! Nipo hapa kukusaidia kusimamia ${business?.name || "duka lako"}. `;
    const suggestions: string[] = [];

    const lower = prompt.toLowerCase();
    if (lower.includes("stock") || lower.includes("bidhaa") || lower.includes("low")) {
      if (lowStock.length > 0) {
        answer += `Kuna bidhaa ${lowStock.length} zenye stock ndogo: ${lowStock.map((p) => `${p.name} (${p.stock} ${p.unit})`).join(", ")}. Inashauriwa kuagiza kwa muuzaji wa jumla.`;
        suggestions.push("Agiza bidhaa kutoka kwa supplier", "Angalia orodha ya bidhaa zote");
      } else {
        answer +=
          "Stock yako iko sawa kwa sasa! Hakuna bidhaa iliyo chini ya kiwango cha tahadhari.";
        suggestions.push(
          "Angalia ripoti ya mauzo ya leo",
          "Weka punguzo kwa bidhaa zinazotembea polepole",
        );
      }
    } else if (lower.includes("deni") || lower.includes("debt") || lower.includes("credit")) {
      answer +=
        "Kumbuka kutuma vikumbusho vya SMS au WhatsApp kwa wateja wenye madeni kabla ya tarehe 30 ya mwezi.";
      suggestions.push("Tuma ujumbe wa deni kwa WhatsApp", "Tazama kitabu cha madeni");
    } else {
      answer += `Mauzo na mahesabu ya duka lako yamehifadhiwa salama kwenye PostgreSQL. Unaweza kutazama ripoti au kusimamia stoo kwa urahisi.`;
      suggestions.push("Tazama ripoti ya faida ya mwezi", "Ongeza bidhaa mpya");
    }

    res.json({
      text: answer,
      actionSuggestions: suggestions,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Copilot query failed" });
  }
});
