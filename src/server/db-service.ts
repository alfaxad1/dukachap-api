import { eq, and, sql, desc, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  businesses,
  users,
  products,
  customers,
  customerLedger,
  sales,
  mpesaTransactions,
  expenses,
  invoices,
  auditLogs,
} from '../db/schema.ts';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import {
  Product,
  Customer,
  CustomerLedgerEntry,
  Sale,
  MpesaTransaction,
  Expense,
  Invoice,
  BusinessSettings,
  AnalyticsSummary,
  SaleItem,
  SalePayment
} from '../shared/types.ts';

// Helper to hash passwords and PINs
export async function hashCredential(plainText: string): Promise<string> {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(plainText, salt);
}

export async function compareCredential(plainText: string, hashed: string): Promise<boolean> {
  return bcrypt.compare(plainText, hashed);
}

// ---------------------------------------------------------------------------
// Audit Logging
// ---------------------------------------------------------------------------
export async function recordAuditLog(
  businessId: string,
  userId: string | null,
  userName: string | null,
  userRole: string | null,
  action: string,
  entityType: string,
  entityId: string | null,
  details: any,
  ipAddress?: string
) {
  try {
    const id = `audit-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    await db.insert(auditLogs).values({
      id,
      businessId,
      userId,
      userName,
      userRole,
      action,
      entityType,
      entityId,
      details,
      ipAddress: ipAddress || null,
    });
  } catch (err) {
    console.error('[AuditLog] Failed to record audit log:', err);
  }
}

// ---------------------------------------------------------------------------
// Business / Tenant Management
// ---------------------------------------------------------------------------
export async function getBusinessById(businessId: string): Promise<BusinessSettings | null> {
  try {
    const rows = await db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1);
    if (!rows.length) return null;
    const b = rows[0];
    return {
      id: b.id,
      name: b.name,
      tagline: b.tagline || '',
      tillNumber: b.tillNumber || '',
      paybillNumber: b.paybillNumber || '',
      accountNumber: b.accountNumber || '',
      bankName: b.bankName || '',
      bankAccountName: b.bankAccountName || '',
      preferredPaymentMethod: (b.preferredPaymentMethod as any) || 'MPESA_TILL',
      phone: b.phone,
      email: b.email || '',
      address: b.address || '',
      town: b.town || 'Nairobi',
      kraPin: b.kraPin || undefined,
      vatRegistered: b.vatRegistered ?? false,
      vatRate: Number(b.vatRate) || 16,
      currency: b.currency || 'KES',
      receiptFooterMessage: b.receiptFooterMessage || '',
      activePlan: (b.activePlan as any) || 'STARTER',
      planExpiresAt: b.planExpiresAt,
      industryCode: b.industryCode || undefined,
      businessType: b.businessType || undefined,
      businessSize: b.businessSize || undefined,
      configuration: b.configuration || {},
      trialEndsAt: b.trialEndsAt || null,
      trialExpiresAt: b.trialExpiresAt?.toISOString?.() || b.trialExpiresAt || undefined,
      subscriptionStatus: b.subscriptionStatus || 'LEGACY',
    };
  } catch (error) {
    console.error('Failed to get business:', error);
    throw new Error('Database query failed for business', { cause: error });
  }
}

export async function updateBusiness(
  businessId: string,
  updates: Partial<BusinessSettings>,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<BusinessSettings> {
  try {
    const updateObj: Record<string, any> = { updatedAt: new Date() };
    if (updates.name !== undefined) updateObj.name = updates.name;
    if (updates.tagline !== undefined) updateObj.tagline = updates.tagline;
    if (updates.tillNumber !== undefined) updateObj.tillNumber = updates.tillNumber;
    if (updates.paybillNumber !== undefined) updateObj.paybillNumber = updates.paybillNumber;
    if (updates.accountNumber !== undefined) updateObj.accountNumber = updates.accountNumber;
    if (updates.phone !== undefined) updateObj.phone = updates.phone;
    if (updates.email !== undefined) updateObj.email = updates.email;
    if (updates.address !== undefined) updateObj.address = updates.address;
    if (updates.town !== undefined) updateObj.town = updates.town;
    if (updates.kraPin !== undefined) updateObj.kraPin = updates.kraPin;
    if (updates.vatRegistered !== undefined) updateObj.vatRegistered = updates.vatRegistered;
    if (updates.vatRate !== undefined) updateObj.vatRate = updates.vatRate.toString();
    if (updates.currency !== undefined) updateObj.currency = updates.currency;
    if (updates.receiptFooterMessage !== undefined) updateObj.receiptFooterMessage = updates.receiptFooterMessage;
    if (updates.activePlan !== undefined) updateObj.activePlan = updates.activePlan;
    if (updates.planExpiresAt !== undefined) updateObj.planExpiresAt = updates.planExpiresAt;
    if (updates.mpesaConsumerKey !== undefined) updateObj.mpesaConsumerKey = updates.mpesaConsumerKey;
    if (updates.mpesaConsumerSecret !== undefined) updateObj.mpesaConsumerSecret = updates.mpesaConsumerSecret;
    if (updates.mpesaPasskey !== undefined) updateObj.mpesaPasskey = updates.mpesaPasskey;
    if (updates.whatsappApiKey !== undefined) updateObj.whatsappApiKey = updates.whatsappApiKey;
    if (updates.whatsappPhoneId !== undefined) updateObj.whatsappPhoneId = updates.whatsappPhoneId;

    await db.update(businesses).set(updateObj).where(eq(businesses.id, businessId));

    await recordAuditLog(
      businessId,
      userId || null,
      userName || null,
      userRole || null,
      'SETTINGS_UPDATE',
      'BUSINESS',
      businessId,
      { updatedFields: Object.keys(updates) }
    );

    const updated = await getBusinessById(businessId);
    if (!updated) throw new Error('Business not found');
    return updated;
  } catch (error) {
    console.error('Failed to update business:', error);
    throw new Error('Database update failed for business', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Users & Staff
// ---------------------------------------------------------------------------
export async function getStaffByBusiness(businessId: string) {
  try {
    const rows = await db
      .select({
        id: users.id,
        businessId: users.businessId,
        email: users.email,
        name: users.name,
        role: users.role,
        phone: users.phone,
        isActive: users.isActive,
      })
      .from(users)
      .where(and(eq(users.businessId, businessId), eq(users.isActive, true)));
    return rows;
  } catch (error) {
    console.error('Failed to get staff:', error);
    throw new Error('Database query failed for staff', { cause: error });
  }
}

export async function findUserByEmail(email: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.email, email.toLowerCase().trim())).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to find user by email:', error);
    throw new Error('Database query failed for user', { cause: error });
  }
}

export async function findUserById(userId: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to find user by id:', error);
    throw new Error('Database query failed for user', { cause: error });
  }
}

export async function findUserByFirebaseUid(firebaseUid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.firebaseUid, firebaseUid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error('Failed to find user by firebase uid:', error);
    throw new Error('Database query failed for user', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Products (Scoped to businessId)
// ---------------------------------------------------------------------------
export async function getProducts(businessId: string): Promise<Product[]> {
  try {
    const rows = await db
      .select()
      .from(products)
      .where(eq(products.businessId, businessId))
      .orderBy(products.name);

    return rows.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      sku: p.sku,
      barcode: p.barcode || '',
      costPrice: Number(p.costPrice),
      sellingPrice: Number(p.sellingPrice),
      wholesalePrice: p.wholesalePrice ? Number(p.wholesalePrice) : undefined,
      stock: p.stock,
      minStockAlert: p.minStockAlert,
      unit: p.unit,
      imageUrl: p.imageUrl || undefined,
      updatedAt: p.updatedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to get products:', error);
    throw new Error('Database query failed for products', { cause: error });
  }
}

export async function getProductById(businessId: string, productId: string): Promise<Product | null> {
  try {
    const rows = await db
      .select()
      .from(products)
      .where(and(eq(products.businessId, businessId), eq(products.id, productId)))
      .limit(1);

    if (!rows.length) return null;
    const p = rows[0];
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      sku: p.sku,
      barcode: p.barcode || '',
      costPrice: Number(p.costPrice),
      sellingPrice: Number(p.sellingPrice),
      wholesalePrice: p.wholesalePrice ? Number(p.wholesalePrice) : undefined,
      stock: p.stock,
      minStockAlert: p.minStockAlert,
      unit: p.unit,
      imageUrl: p.imageUrl || undefined,
      updatedAt: p.updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to get product by id:', error);
    throw new Error('Database query failed for product', { cause: error });
  }
}

export async function createProduct(
  businessId: string,
  data: Omit<Product, 'id' | 'updatedAt'>,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<Product> {
  try {
    const id = `prod-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date();

    await db.insert(products).values({
      id,
      businessId,
      name: data.name.trim(),
      category: data.category.trim() || 'General',
      sku: data.sku.trim(),
      barcode: data.barcode?.trim() || '',
      costPrice: data.costPrice.toFixed(2),
      sellingPrice: data.sellingPrice.toFixed(2),
      wholesalePrice: data.wholesalePrice ? data.wholesalePrice.toFixed(2) : null,
      stock: Math.floor(data.stock),
      minStockAlert: Math.floor(data.minStockAlert || 5),
      unit: data.unit || 'pcs',
      imageUrl: data.imageUrl || null,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(
      businessId,
      userId || null,
      userName || null,
      userRole || null,
      'PRODUCT_CREATE',
      'PRODUCT',
      id,
      { name: data.name, sellingPrice: data.sellingPrice, stock: data.stock }
    );

    const created = await getProductById(businessId, id);
    if (!created) throw new Error('Product creation verification failed');
    return created;
  } catch (error) {
    console.error('Failed to create product:', error);
    throw new Error('Database insert failed for product', { cause: error });
  }
}

export async function updateProduct(
  businessId: string,
  productId: string,
  updates: Partial<Product>,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<Product> {
  try {
    const existing = await getProductById(businessId, productId);
    if (!existing) {
      throw new Error(`Product ${productId} not found in this shop`);
    }

    const updateObj: Record<string, any> = { updatedAt: new Date() };
    if (updates.name !== undefined) updateObj.name = updates.name.trim();
    if (updates.category !== undefined) updateObj.category = updates.category.trim();
    if (updates.sku !== undefined) updateObj.sku = updates.sku.trim();
    if (updates.barcode !== undefined) updateObj.barcode = updates.barcode.trim();
    if (updates.costPrice !== undefined) updateObj.costPrice = updates.costPrice.toFixed(2);
    if (updates.sellingPrice !== undefined) updateObj.sellingPrice = updates.sellingPrice.toFixed(2);
    if (updates.wholesalePrice !== undefined)
      updateObj.wholesalePrice = updates.wholesalePrice ? updates.wholesalePrice.toFixed(2) : null;
    if (updates.stock !== undefined) updateObj.stock = Math.floor(updates.stock);
    if (updates.minStockAlert !== undefined) updateObj.minStockAlert = Math.floor(updates.minStockAlert);
    if (updates.unit !== undefined) updateObj.unit = updates.unit;
    if (updates.imageUrl !== undefined) updateObj.imageUrl = updates.imageUrl;

    await db
      .update(products)
      .set(updateObj)
      .where(and(eq(products.businessId, businessId), eq(products.id, productId)));

    await recordAuditLog(
      businessId,
      userId || null,
      userName || null,
      userRole || null,
      'PRODUCT_UPDATE',
      'PRODUCT',
      productId,
      { changes: updates, previous: existing }
    );

    const updated = await getProductById(businessId, productId);
    if (!updated) throw new Error('Product not found after update');
    return updated;
  } catch (error) {
    console.error('Failed to update product:', error);
    throw new Error('Database update failed for product', { cause: error });
  }
}

export async function adjustStock(
  businessId: string,
  productId: string,
  delta: number,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<Product> {
  try {
    const existing = await getProductById(businessId, productId);
    if (!existing) {
      throw new Error(`Product ${productId} not found`);
    }

    const newStock = Math.max(0, existing.stock + delta);
    await db
      .update(products)
      .set({ stock: newStock, updatedAt: new Date() })
      .where(and(eq(products.businessId, businessId), eq(products.id, productId)));

    await recordAuditLog(
      businessId,
      userId || null,
      userName || null,
      userRole || null,
      'STOCK_ADJUSTMENT',
      'PRODUCT',
      productId,
      { delta, oldStock: existing.stock, newStock }
    );

    const updated = await getProductById(businessId, productId);
    if (!updated) throw new Error('Product not found after adjustment');
    return updated;
  } catch (error) {
    console.error('Failed to adjust stock:', error);
    throw new Error('Database stock adjustment failed', { cause: error });
  }
}

export async function deleteProduct(
  businessId: string,
  productId: string,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<boolean> {
  try {
    const existing = await getProductById(businessId, productId);
    if (!existing) return false;

    await db
      .delete(products)
      .where(and(eq(products.businessId, businessId), eq(products.id, productId)));

    await recordAuditLog(
      businessId,
      userId || null,
      userName || null,
      userRole || null,
      'PRODUCT_DELETE',
      'PRODUCT',
      productId,
      { deletedProduct: existing }
    );

    return true;
  } catch (error) {
    console.error('Failed to delete product:', error);
    throw new Error('Database delete failed for product', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Customers & Debtors (Scoped to businessId)
// ---------------------------------------------------------------------------
export async function getCustomers(businessId: string): Promise<Customer[]> {
  try {
    const rows = await db
      .select()
      .from(customers)
      .where(eq(customers.businessId, businessId))
      .orderBy(customers.name);

    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      estate: c.estate || '',
      nationalId: c.nationalId || undefined,
      creditLimit: Number(c.creditLimit),
      currentDebt: Number(c.currentDebt),
      totalPurchases: Number(c.totalPurchases),
      notes: c.notes || undefined,
      createdAt: c.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to get customers:', error);
    throw new Error('Database query failed for customers', { cause: error });
  }
}

export async function getCustomerById(businessId: string, customerId: string): Promise<Customer | null> {
  try {
    const rows = await db
      .select()
      .from(customers)
      .where(and(eq(customers.businessId, businessId), eq(customers.id, customerId)))
      .limit(1);

    if (!rows.length) return null;
    const c = rows[0];
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      estate: c.estate || '',
      nationalId: c.nationalId || undefined,
      creditLimit: Number(c.creditLimit),
      currentDebt: Number(c.currentDebt),
      totalPurchases: Number(c.totalPurchases),
      notes: c.notes || undefined,
      createdAt: c.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to get customer by id:', error);
    throw new Error('Database query failed for customer', { cause: error });
  }
}

export async function createCustomer(
  businessId: string,
  data: Omit<Customer, 'id' | 'currentDebt' | 'totalPurchases' | 'createdAt'>,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<Customer> {
  try {
    const id = `cust-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const now = new Date();

    await db.insert(customers).values({
      id,
      businessId,
      name: data.name.trim(),
      phone: data.phone.trim(),
      estate: data.estate?.trim() || '',
      nationalId: data.nationalId?.trim() || null,
      creditLimit: (data.creditLimit || 0).toFixed(2),
      currentDebt: '0.00',
      totalPurchases: '0.00',
      notes: data.notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    });

    await recordAuditLog(
      businessId,
      userId || null,
      userName || null,
      userRole || null,
      'CUSTOMER_CREATE',
      'CUSTOMER',
      id,
      { name: data.name, phone: data.phone, creditLimit: data.creditLimit }
    );

    const created = await getCustomerById(businessId, id);
    if (!created) throw new Error('Customer creation verification failed');
    return created;
  } catch (error) {
    console.error('Failed to create customer:', error);
    throw new Error('Database insert failed for customer', { cause: error });
  }
}

export async function recordRepayment(
  businessId: string,
  customerId: string,
  amount: number,
  paymentMethod: 'CASH' | 'MPESA',
  mpesaReceipt?: string,
  notes?: string,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<{ customer: Customer; ledgerEntry: CustomerLedgerEntry }> {
  try {
    if (amount <= 0) {
      throw new Error('Repayment amount must be positive');
    }

    return await db.transaction(async (tx) => {
      const custRows = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.businessId, businessId), eq(customers.id, customerId)))
        .limit(1);

      if (!custRows.length) {
        throw new Error('Customer not found in this business');
      }

      const cust = custRows[0];
      const prevDebt = Number(cust.currentDebt);
      const newDebt = Math.max(0, prevDebt - amount);

      await tx
        .update(customers)
        .set({
          currentDebt: newDebt.toFixed(2),
          updatedAt: new Date(),
        })
        .where(and(eq(customers.businessId, businessId), eq(customers.id, customerId)));

      const ledgerId = `ledg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const nowStr = new Date().toISOString();

      await tx.insert(customerLedger).values({
        id: ledgerId,
        businessId,
        customerId,
        type: 'CREDIT_REPAYMENT',
        amount: amount.toFixed(2),
        balanceAfter: newDebt.toFixed(2),
        paymentMethod,
        mpesaReceipt: mpesaReceipt || null,
        notes: notes || null,
        date: nowStr,
        createdAt: new Date(),
      });

      await recordAuditLog(
        businessId,
        userId || null,
        userName || null,
        userRole || null,
        'DEBT_REPAYMENT',
        'CUSTOMER',
        customerId,
        { amount, paymentMethod, mpesaReceipt, prevDebt, newDebt }
      );

      return {
        customer: {
          id: cust.id,
          name: cust.name,
          phone: cust.phone,
          estate: cust.estate || '',
          nationalId: cust.nationalId || undefined,
          creditLimit: Number(cust.creditLimit),
          currentDebt: newDebt,
          totalPurchases: Number(cust.totalPurchases),
          notes: cust.notes || undefined,
          createdAt: cust.createdAt.toISOString(),
        },
        ledgerEntry: {
          id: ledgerId,
          customerId,
          type: 'CREDIT_REPAYMENT',
          amount,
          balanceAfter: newDebt,
          paymentMethod,
          mpesaReceipt,
          notes,
          date: nowStr,
        },
      };
    });
  } catch (error) {
    console.error('Failed to record repayment:', error);
    throw new Error(error instanceof Error ? error.message : 'Database transaction failed for repayment', {
      cause: error,
    });
  }
}

export async function getCustomerLedger(businessId: string, customerId: string): Promise<CustomerLedgerEntry[]> {
  try {
    const rows = await db
      .select()
      .from(customerLedger)
      .where(and(eq(customerLedger.businessId, businessId), eq(customerLedger.customerId, customerId)))
      .orderBy(desc(customerLedger.createdAt));

    return rows.map((r) => ({
      id: r.id,
      customerId: r.customerId,
      type: r.type as any,
      amount: Number(r.amount),
      balanceAfter: Number(r.balanceAfter),
      referenceSaleId: r.referenceSaleId || undefined,
      paymentMethod: r.paymentMethod as any,
      mpesaReceipt: r.mpesaReceipt || undefined,
      notes: r.notes || undefined,
      date: r.date,
    }));
  } catch (error) {
    console.error('Failed to get customer ledger:', error);
    throw new Error('Database query failed for customer ledger', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Sales & Idempotency (Atomic Database Transaction Scoped to businessId)
// ---------------------------------------------------------------------------
export async function getSales(businessId: string): Promise<Sale[]> {
  try {
    const rows = await db
      .select()
      .from(sales)
      .where(eq(sales.businessId, businessId))
      .orderBy(desc(sales.createdAt));

    return rows.map((s) => ({
      id: s.id,
      receiptNo: s.receiptNo,
      items: s.items as SaleItem[],
      subtotal: Number(s.subtotal),
      discount: Number(s.discount),
      tax: Number(s.tax),
      total: Number(s.total),
      profit: Number(s.profit),
      payment: s.payment as SalePayment,
      customerId: s.customerId || undefined,
      customerName: s.customerName || undefined,
      cashierName: s.cashierName,
      status: s.status as any,
      isOffline: s.isOffline ?? false,
      createdAt: s.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to get sales:', error);
    throw new Error('Database query failed for sales', { cause: error });
  }
}

export interface CreateSaleInput {
  idempotencyKey?: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  profit?: number;
  payment: SalePayment;
  customerId?: string;
  customerName?: string;
  cashierId?: string;
  cashierName: string;
  isOffline?: boolean;
}

export async function processSaleTransaction(
  businessId: string,
  input: CreateSaleInput,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<{ sale: Sale; isDuplicate: boolean }> {
  try {
    // 1. Idempotency Check
    if (input.idempotencyKey) {
      const existing = await db
        .select()
        .from(sales)
        .where(and(eq(sales.businessId, businessId), eq(sales.idempotencyKey, input.idempotencyKey)))
        .limit(1);

      if (existing.length > 0) {
        const s = existing[0];
        console.log(`[Idempotency] Sale already processed for key ${input.idempotencyKey}`);
        return {
          sale: {
            id: s.id,
            receiptNo: s.receiptNo,
            items: s.items as SaleItem[],
            subtotal: Number(s.subtotal),
            discount: Number(s.discount),
            tax: Number(s.tax),
            total: Number(s.total),
            profit: Number(s.profit),
            payment: s.payment as SalePayment,
            customerId: s.customerId || undefined,
            customerName: s.customerName || undefined,
            cashierName: s.cashierName,
            status: s.status as any,
            isOffline: s.isOffline ?? false,
            createdAt: s.createdAt.toISOString(),
          },
          isDuplicate: true,
        };
      }
    }

    // 2. Server-side Validation
    if (!input.items || input.items.length === 0) {
      throw new Error('Sale must contain at least one item');
    }
    if (input.discount < 0) {
      throw new Error('Discount cannot be negative');
    }
    if (input.total < 0) {
      throw new Error('Total cannot be negative');
    }

    // Calculate & verify item subtotals and cost
    let calculatedSubtotal = 0;
    let totalCostPrice = 0;

    for (const item of input.items) {
      if (item.quantity <= 0) {
        throw new Error(`Quantity for ${item.name} must be greater than zero`);
      }
      calculatedSubtotal += item.unitPrice * item.quantity;
      totalCostPrice += (item.costPrice || 0) * item.quantity;
    }

    // Allow rounding tolerance (0.05)
    if (Math.abs(calculatedSubtotal - input.subtotal) > 0.1) {
      input.subtotal = calculatedSubtotal;
    }

    const calculatedTotal = Math.max(0, input.subtotal - input.discount + input.tax);
    if (Math.abs(calculatedTotal - input.total) > 0.1) {
      input.total = calculatedTotal;
    }

    // Verify payment breakdown
    const { cashAmount = 0, mpesaAmount = 0, creditAmount = 0 } = input.payment;
    if (cashAmount < 0 || mpesaAmount < 0 || creditAmount < 0) {
      throw new Error('Payment components cannot be negative');
    }
    const paymentSum = cashAmount + mpesaAmount + creditAmount;
    if (Math.abs(paymentSum - input.total) > 0.1) {
      throw new Error(`Payment allocation (${paymentSum.toFixed(2)}) must equal sale total (${input.total.toFixed(2)})`);
    }

    // Verified profit
    const verifiedProfit = Math.max(0, input.total - totalCostPrice);

    // 3. Database Transaction
    return await db.transaction(async (tx) => {
      // Deduct stock safely with row lock check (Pessimistic lock in PostgreSQL)
      for (const item of input.items) {
        const prodRows = await tx
          .select()
          .from(products)
          .where(and(eq(products.businessId, businessId), eq(products.id, item.productId)))
          .for('update')
          .limit(1);

        if (!prodRows.length) {
          throw new Error(`Product ${item.name} (${item.productId}) does not exist in this shop`);
        }

        // Do not silently accept overselling: require sufficient stock and fail the
        // transaction so earlier stock changes and the sale are rolled back together.
        const updatedRows = await tx
          .update(products)
          .set({
            stock: sql`${products.stock} - ${item.quantity}`,
            updatedAt: new Date(),
          })
          .where(and(
            eq(products.businessId, businessId),
            eq(products.id, item.productId),
            sql`${products.stock} >= ${item.quantity}`,
          ))
          .returning({ id: products.id });
        if (updatedRows.length === 0) {
          throw new Error(`Insufficient stock for ${item.name} (${item.productId})`);
        }
      }

      // Generate receipt number
      const datePrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const randSuffix = Math.floor(1000 + Math.random() * 9000);
      const receiptNo = `DC-${datePrefix}-${randSuffix}`;
      const saleId = `sale-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
      const now = new Date();

      // If credit sale, update customer balance & insert ledger entry
      if (creditAmount > 0 && input.customerId) {
        const custRows = await tx
          .select()
          .from(customers)
          .where(and(eq(customers.businessId, businessId), eq(customers.id, input.customerId)))
          .limit(1);

        if (custRows.length > 0) {
          const cust = custRows[0];
          const prevDebt = Number(cust.currentDebt);
          const newDebt = prevDebt + creditAmount;
          const newTotalPurchases = Number(cust.totalPurchases) + input.total;

          await tx
            .update(customers)
            .set({
              currentDebt: newDebt.toFixed(2),
              totalPurchases: newTotalPurchases.toFixed(2),
              updatedAt: now,
            })
            .where(and(eq(customers.businessId, businessId), eq(customers.id, input.customerId)));

          await tx.insert(customerLedger).values({
            id: `ledg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
            businessId,
            customerId: input.customerId,
            type: 'DEBIT_CREDIT_SALE',
            amount: creditAmount.toFixed(2),
            balanceAfter: newDebt.toFixed(2),
            referenceSaleId: saleId,
            notes: `Credit purchase on receipt ${receiptNo}`,
            date: now.toISOString(),
            createdAt: now,
          });
        }
      }

      // Insert sale
      await tx.insert(sales).values({
        id: saleId,
        businessId,
        receiptNo,
        idempotencyKey: input.idempotencyKey || null,
        items: input.items,
        subtotal: input.subtotal.toFixed(2),
        discount: input.discount.toFixed(2),
        tax: input.tax.toFixed(2),
        total: input.total.toFixed(2),
        profit: verifiedProfit.toFixed(2),
        payment: input.payment,
        customerId: input.customerId || null,
        customerName: input.customerName || null,
        cashierId: input.cashierId || null,
        cashierName: input.cashierName,
        status: 'COMPLETED',
        isOffline: input.isOffline ?? false,
        createdAt: now,
      });

      const newSale: Sale = {
        id: saleId,
        receiptNo,
        items: input.items,
        subtotal: input.subtotal,
        discount: input.discount,
        tax: input.tax,
        total: input.total,
        profit: verifiedProfit,
        payment: input.payment,
        customerId: input.customerId,
        customerName: input.customerName,
        cashierName: input.cashierName,
        status: 'COMPLETED',
        isOffline: input.isOffline ?? false,
        createdAt: now.toISOString(),
      };

      await recordAuditLog(
        businessId,
        userId || null,
        userName || null,
        userRole || null,
        'SALE_CREATE',
        'SALE',
        saleId,
        { receiptNo, total: input.total, paymentMethod: input.payment.method, discount: input.discount }
      );

      return { sale: newSale, isDuplicate: false };
    });
  } catch (error) {
    console.error('Failed to process sale:', error);
    throw new Error(error instanceof Error ? error.message : 'Database transaction failed for sale', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Expenses (Scoped to businessId)
// ---------------------------------------------------------------------------
export async function getExpenses(businessId: string): Promise<Expense[]> {
  try {
    const rows = await db
      .select()
      .from(expenses)
      .where(eq(expenses.businessId, businessId))
      .orderBy(desc(expenses.createdAt));

    return rows.map((e) => ({
      id: e.id,
      title: e.title,
      category: e.category as any,
      amount: Number(e.amount),
      paymentMethod: e.paymentMethod as any,
      payee: e.payee || undefined,
      receiptNo: e.receiptNo || undefined,
      date: e.date,
      notes: e.notes || undefined,
    }));
  } catch (error) {
    console.error('Failed to get expenses:', error);
    throw new Error('Database query failed for expenses', { cause: error });
  }
}

export async function createExpense(
  businessId: string,
  data: Omit<Expense, 'id' | 'date'>,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<Expense> {
  try {
    const id = `exp-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const dateStr = new Date().toISOString();

    await db.insert(expenses).values({
      id,
      businessId,
      title: data.title.trim(),
      category: data.category,
      amount: data.amount.toFixed(2),
      paymentMethod: data.paymentMethod || 'CASH',
      payee: data.payee?.trim() || null,
      receiptNo: data.receiptNo?.trim() || null,
      date: dateStr,
      notes: data.notes?.trim() || null,
      createdAt: new Date(),
    });

    await recordAuditLog(
      businessId,
      userId || null,
      userName || null,
      userRole || null,
      'EXPENSE_CREATE',
      'EXPENSE',
      id,
      { title: data.title, amount: data.amount, category: data.category }
    );

    return {
      id,
      title: data.title,
      category: data.category,
      amount: data.amount,
      paymentMethod: data.paymentMethod,
      payee: data.payee,
      receiptNo: data.receiptNo,
      date: dateStr,
      notes: data.notes,
    };
  } catch (error) {
    console.error('Failed to create expense:', error);
    throw new Error('Database insert failed for expense', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Invoices (Scoped to businessId)
// ---------------------------------------------------------------------------
export async function getInvoices(businessId: string): Promise<Invoice[]> {
  try {
    const rows = await db
      .select()
      .from(invoices)
      .where(eq(invoices.businessId, businessId))
      .orderBy(desc(invoices.createdAt));

    return rows.map((i) => ({
      id: i.id,
      invoiceNo: i.invoiceNo,
      customerId: i.customerId || undefined,
      customerName: i.customerName,
      customerPhone: i.customerPhone,
      customerEmail: i.customerEmail || undefined,
      customerAddress: i.customerAddress || undefined,
      items: i.items as any,
      subtotal: Number(i.subtotal),
      tax: Number(i.tax),
      total: Number(i.total),
      dueDate: i.dueDate,
      status: i.status as any,
      notes: i.notes || undefined,
      createdAt: i.createdAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed to get invoices:', error);
    throw new Error('Database query failed for invoices', { cause: error });
  }
}

export async function createInvoice(
  businessId: string,
  data: Omit<Invoice, 'id' | 'invoiceNo' | 'createdAt'>,
  userId?: string,
  userName?: string,
  userRole?: string
): Promise<Invoice> {
  try {
    const id = `inv-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const invoiceNo = `INV-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const now = new Date();

    await db.insert(invoices).values({
      id,
      businessId,
      invoiceNo,
      customerId: data.customerId || null,
      customerName: data.customerName.trim(),
      customerPhone: data.customerPhone.trim(),
      customerEmail: data.customerEmail?.trim() || null,
      customerAddress: data.customerAddress?.trim() || null,
      items: data.items,
      subtotal: data.subtotal.toFixed(2),
      tax: (data.tax || 0).toFixed(2),
      total: data.total.toFixed(2),
      dueDate: data.dueDate,
      status: data.status || 'DRAFT',
      notes: data.notes?.trim() || null,
      createdAt: now,
    });

    await recordAuditLog(
      businessId,
      userId || null,
      userName || null,
      userRole || null,
      'INVOICE_CREATE',
      'INVOICE',
      id,
      { invoiceNo, customerName: data.customerName, total: data.total }
    );

    return {
      id,
      invoiceNo,
      customerId: data.customerId,
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      customerEmail: data.customerEmail,
      customerAddress: data.customerAddress,
      items: data.items,
      subtotal: data.subtotal,
      tax: data.tax || 0,
      total: data.total,
      dueDate: data.dueDate,
      status: data.status || 'DRAFT',
      notes: data.notes,
      createdAt: now.toISOString(),
    };
  } catch (error) {
    console.error('Failed to create invoice:', error);
    throw new Error('Database insert failed for invoice', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// M-Pesa Transactions & Safaricom Daraja STK Push Simulation / Verification
// ---------------------------------------------------------------------------
export async function getMpesaTransactions(businessId: string): Promise<MpesaTransaction[]> {
  try {
    const rows = await db
      .select()
      .from(mpesaTransactions)
      .where(eq(mpesaTransactions.businessId, businessId))
      .orderBy(desc(mpesaTransactions.createdAt));

    return rows.map((m) => ({
      id: m.id,
      checkoutRequestId: m.checkoutRequestId || undefined,
      merchantRequestId: m.merchantRequestId || undefined,
      receiptNo: m.receiptNo,
      phoneNumber: m.phoneNumber,
      amount: Number(m.amount),
      status: m.status as any,
      accountReference: m.accountReference,
      transactionDate: m.transactionDate,
      type: m.type as any,
      customerName: m.customerName || undefined,
      matchedSaleId: m.matchedSaleId || undefined,
    }));
  } catch (error) {
    console.error('Failed to get mpesa transactions:', error);
    throw new Error('Database query failed for mpesa transactions', { cause: error });
  }
}

export async function recordMpesaTransaction(
  businessId: string,
  data: {
    receiptNo: string;
    phoneNumber: string;
    amount: number;
    accountReference: string;
    checkoutRequestId?: string;
    merchantRequestId?: string;
    customerName?: string;
    status: 'SUCCESS' | 'PENDING' | 'FAILED';
    type?: 'STK_PUSH' | 'C2B_TILL' | 'C2B_PAYBILL' | 'OFFLINE_MANUAL';
    isVerified?: boolean;
    rawCallback?: any;
  }
): Promise<MpesaTransaction> {
  try {
    const id = `mpesa-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const dateStr = new Date().toISOString();

    await db.insert(mpesaTransactions).values({
      id,
      businessId,
      checkoutRequestId: data.checkoutRequestId || null,
      merchantRequestId: data.merchantRequestId || null,
      receiptNo: data.receiptNo,
      phoneNumber: data.phoneNumber,
      amount: data.amount.toFixed(2),
      status: data.status,
      accountReference: data.accountReference,
      transactionDate: dateStr,
      type: data.type || 'STK_PUSH',
      customerName: data.customerName || null,
      isVerified: data.isVerified ?? false,
      rawCallback: data.rawCallback || null,
      createdAt: new Date(),
    });

    return {
      id,
      checkoutRequestId: data.checkoutRequestId,
      merchantRequestId: data.merchantRequestId,
      receiptNo: data.receiptNo,
      phoneNumber: data.phoneNumber,
      amount: data.amount,
      status: data.status,
      accountReference: data.accountReference,
      transactionDate: dateStr,
      type: (data.type as any) || 'STK_PUSH',
      customerName: data.customerName,
    };
  } catch (error) {
    console.error('Failed to record mpesa transaction:', error);
    throw new Error('Database insert failed for mpesa transaction', { cause: error });
  }
}

// ---------------------------------------------------------------------------
// Analytics Summary (Scoped to businessId)
// ---------------------------------------------------------------------------
export async function getAnalyticsSummary(businessId: string): Promise<AnalyticsSummary> {
  try {
    const allSales = await getSales(businessId);
    const allExpenses = await getExpenses(businessId);
    const allProducts = await getProducts(businessId);
    const allCustomers = await getCustomers(businessId);

    const todayStr = new Date().toISOString().slice(0, 10);
    const currentMonthStr = new Date().toISOString().slice(0, 7);

    const todaySalesList = allSales.filter((s) => s.createdAt.startsWith(todayStr));
    const todaySales = todaySalesList.reduce((sum, s) => sum + s.total, 0);
    const todayProfit = todaySalesList.reduce((sum, s) => sum + s.profit, 0);
    const todayTransactionsCount = todaySalesList.length;

    const totalInventoryValue = allProducts.reduce((sum, p) => sum + p.sellingPrice * p.stock, 0);
    const totalStockCost = allProducts.reduce((sum, p) => sum + p.costPrice * p.stock, 0);
    const lowStockItemsCount = allProducts.filter((p) => p.stock <= p.minStockAlert).length;

    const debtors = allCustomers.filter((c) => c.currentDebt > 0);
    const totalOutstandingDebt = debtors.reduce((sum, c) => sum + c.currentDebt, 0);
    const debtorsCount = debtors.length;

    const monthSalesList = allSales.filter((s) => s.createdAt.startsWith(currentMonthStr));
    const monthSales = monthSalesList.reduce((sum, s) => sum + s.total, 0);
    const monthExpenses = allExpenses
      .filter((e) => e.date.startsWith(currentMonthStr))
      .reduce((sum, e) => sum + e.amount, 0);
    const monthNetProfit = monthSalesList.reduce((sum, s) => sum + s.profit, 0) - monthExpenses;

    const cashTotal = allSales.reduce((sum, s) => sum + (s.payment.cashAmount || 0), 0);
    const mpesaTotal = allSales.reduce((sum, s) => sum + (s.payment.mpesaAmount || 0), 0);
    const creditTotal = allSales.reduce((sum, s) => sum + (s.payment.creditAmount || 0), 0);

    // Top selling products
    const productSoldMap: Record<string, { name: string; quantity: number; revenue: number }> = {};
    for (const sale of allSales) {
      for (const item of sale.items) {
        if (!productSoldMap[item.productId]) {
          productSoldMap[item.productId] = { name: item.name, quantity: 0, revenue: 0 };
        }
        productSoldMap[item.productId].quantity += item.quantity;
        productSoldMap[item.productId].revenue += item.subtotal;
      }
    }

    const topSellingProducts = Object.values(productSoldMap)
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    return {
      todaySales,
      todayProfit,
      todayTransactionsCount,
      totalInventoryValue,
      totalStockCost,
      lowStockItemsCount,
      totalOutstandingDebt,
      debtorsCount,
      monthSales,
      monthExpenses,
      monthNetProfit,
      cashVsMpesaRatio: { cashTotal, mpesaTotal, creditTotal },
      topSellingProducts,
      recentSales: allSales.slice(0, 10),
    };
  } catch (error) {
    console.error('Failed to get analytics summary:', error);
    throw new Error('Database query failed for analytics', { cause: error });
  }
}
