import { pgTable, text, serial, integer, numeric, boolean, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

// 1. Businesses (Tenants)
export const businesses = pgTable('businesses', {
  id: text('id').primaryKey(), // UUID or tenant identifier (e.g. b_duka_chapchap)
  name: text('name').notNull(),
  tagline: text('tagline').default(''),
  tillNumber: text('till_number').default(''),
  paybillNumber: text('paybill_number').default(''),
  accountNumber: text('account_number').default(''),
  bankName: text('bank_name').default(''),
  bankAccountName: text('bank_account_name').default(''),
  preferredPaymentMethod: text('preferred_payment_method').default('MPESA_TILL'),
  phone: text('phone').notNull(),
  email: text('email').default(''),
  address: text('address').default(''),
  town: text('town').default('Nairobi'),
  kraPin: text('kra_pin'),
  vatRegistered: boolean('vat_registered').default(false),
  vatRate: numeric('vat_rate', { precision: 5, scale: 2 }).default('16.00'),
  currency: text('currency').default('KES'),
  receiptFooterMessage: text('receipt_footer_message').default('Asante kwa kununua nasi! Karibu tena.'),
  activePlan: text('active_plan').default('STARTER'), // STARTER, PRO, MULTI_BRANCH
  industryCode: text('industry_code'),
  businessType: text('business_type'),
  businessSize: text('business_size'),
  configuration: jsonb('configuration').$type<Record<string, unknown>>().default({}),
  trialStartedAt: timestamp('trial_started_at', { withTimezone: true }),
  trialEndsAt: text('trial_ends_at'), // legacy trial field retained for existing businesses
  trialExpiresAt: timestamp('trial_expires_at', { withTimezone: true }),
  subscriptionStatus: text('subscription_status').default('LEGACY').notNull(),
  planExpiresAt: text('plan_expires_at').notNull(),
  mpesaConsumerKey: text('mpesa_consumer_key'),
  mpesaConsumerSecret: text('mpesa_consumer_secret'),
  mpesaPasskey: text('mpesa_passkey'),
  whatsappApiKey: text('whatsapp_api_key'),
  whatsappPhoneId: text('whatsapp_phone_id'),
  isSuspended: boolean('is_suspended').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Users & Staff
export const users = pgTable('users', {
  id: text('id').primaryKey(), // UUID
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  name: text('name').notNull(),
  role: text('role').notNull().default('CASHIER'), // OWNER, MANAGER, CASHIER
  pinHash: text('pin_hash'), // For quick POS PIN login
  passwordHash: text('password_hash'), // For password login
  firebaseUid: text('firebase_uid'), // For Google Sign-In
  phone: text('phone'),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('users_business_idx').on(table.businessId),
  uniqueIndex('users_business_email_idx').on(table.businessId, table.email),
]);

// 3. Products
export const products = pgTable('products', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  category: text('category').notNull().default('General'),
  sku: text('sku').notNull(),
  barcode: text('barcode').default(''),
  costPrice: numeric('cost_price', { precision: 12, scale: 2 }).notNull().default('0.00'),
  sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull().default('0.00'),
  wholesalePrice: numeric('wholesale_price', { precision: 12, scale: 2 }),
  stock: integer('stock').notNull().default(0),
  minStockAlert: integer('min_stock_alert').notNull().default(5),
  unit: text('unit').notNull().default('pcs'),
  imageUrl: text('image_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('products_business_idx').on(table.businessId),
  index('products_sku_idx').on(table.businessId, table.sku),
  index('products_barcode_idx').on(table.businessId, table.barcode),
]);

// 4. Customers
export const customers = pgTable('customers', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  phone: text('phone').notNull(),
  estate: text('estate').default(''),
  nationalId: text('national_id'),
  creditLimit: numeric('credit_limit', { precision: 12, scale: 2 }).notNull().default('0.00'),
  currentDebt: numeric('current_debt', { precision: 12, scale: 2 }).notNull().default('0.00'),
  totalPurchases: numeric('total_purchases', { precision: 12, scale: 2 }).notNull().default('0.00'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('customers_business_idx').on(table.businessId),
  index('customers_phone_idx').on(table.businessId, table.phone),
]);

// 5. Customer Ledger Entries
export const customerLedger = pgTable('customer_ledger', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  customerId: text('customer_id').notNull().references(() => customers.id, { onDelete: 'cascade' }),
  type: text('type').notNull(), // DEBIT_CREDIT_SALE, CREDIT_REPAYMENT
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  balanceAfter: numeric('balance_after', { precision: 12, scale: 2 }).notNull(),
  referenceSaleId: text('reference_sale_id'),
  paymentMethod: text('payment_method'), // CASH, MPESA
  mpesaReceipt: text('mpesa_receipt'),
  notes: text('notes'),
  date: text('date').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('ledger_business_customer_idx').on(table.businessId, table.customerId),
]);

// 6. Sales
export const sales = pgTable('sales', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  receiptNo: text('receipt_no').notNull(),
  idempotencyKey: text('idempotency_key'), // UUID for duplicate prevention
  items: jsonb('items').notNull(), // Array of SaleItem
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
  discount: numeric('discount', { precision: 12, scale: 2 }).notNull().default('0.00'),
  tax: numeric('tax', { precision: 12, scale: 2 }).notNull().default('0.00'),
  total: numeric('total', { precision: 12, scale: 2 }).notNull(),
  profit: numeric('profit', { precision: 12, scale: 2 }).notNull().default('0.00'),
  payment: jsonb('payment').notNull(), // SalePayment details
  customerId: text('customer_id'),
  customerName: text('customer_name'),
  cashierId: text('cashier_id'),
  cashierName: text('cashier_name').notNull(),
  status: text('status').notNull().default('COMPLETED'), // COMPLETED, CANCELLED, REFUNDED
  isOffline: boolean('is_offline').default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('sales_business_idx').on(table.businessId),
  index('sales_receipt_no_idx').on(table.businessId, table.receiptNo),
  uniqueIndex('sales_idempotency_idx').on(table.businessId, table.idempotencyKey),
]);

// 7. M-Pesa Transactions
export const mpesaTransactions = pgTable('mpesa_transactions', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  checkoutRequestId: text('checkout_request_id'),
  merchantRequestId: text('merchant_request_id'),
  receiptNo: text('receipt_no').notNull(),
  phoneNumber: text('phone_number').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  status: text('status').notNull().default('PENDING'), // SUCCESS, PENDING, FAILED, PENDING_VERIFICATION
  accountReference: text('account_reference').notNull(),
  transactionDate: text('transaction_date').notNull(),
  type: text('type').notNull().default('STK_PUSH'), // STK_PUSH, C2B_TILL, C2B_PAYBILL, OFFLINE_MANUAL
  customerName: text('customer_name'),
  matchedSaleId: text('matched_sale_id'),
  isVerified: boolean('is_verified').default(false).notNull(),
  rawCallback: jsonb('raw_callback'),
  billRefNumber: text('bill_ref_number'),
  claimedBy: text('claimed_by'),
  claimedAt: timestamp('claimed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('mpesa_business_idx').on(table.businessId),
  index('mpesa_receipt_idx').on(table.businessId, table.receiptNo),
]);

// 8. Expenses
export const expenses = pgTable('expenses', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  category: text('category').notNull(),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  paymentMethod: text('payment_method').notNull().default('CASH'),
  payee: text('payee'),
  receiptNo: text('receipt_no'),
  date: text('date').notNull(),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('expenses_business_idx').on(table.businessId),
]);

// 9. Invoices
export const invoices = pgTable('invoices', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  invoiceNo: text('invoice_no').notNull(),
  customerId: text('customer_id'),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerEmail: text('customer_email'),
  customerAddress: text('customer_address'),
  items: jsonb('items').notNull(),
  subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull(),
  tax: numeric('tax', { precision: 12, scale: 2 }).notNull().default('0.00'),
  total: numeric('total', { precision: 12, scale: 2 }).notNull(),
  dueDate: text('due_date').notNull(),
  status: text('status').notNull().default('DRAFT'), // DRAFT, SENT, PAID, OVERDUE
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('invoices_business_idx').on(table.businessId),
]);

// 10. Audit Logs
export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  userId: text('user_id'),
  userName: text('user_name'),
  userRole: text('user_role'),
  action: text('action').notNull(), // PRODUCT_CREATE, PRODUCT_UPDATE, PRODUCT_DELETE, PRICE_CHANGE, STOCK_OVERRIDE, SETTINGS_UPDATE, SALE_CREATE, SALE_REFUND
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  details: jsonb('details'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('audit_business_idx').on(table.businessId),
  index('audit_created_idx').on(table.createdAt),
]);

// Relations

// Increment 3: business-owned payment destinations. Secrets are encrypted at rest.
export const paymentConnections = pgTable('payment_connections', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  channel: text('channel').notNull(), // MPESA, POCHI, BANK
  provider: text('provider').notNull(),
  displayName: text('display_name').notNull(),
  destinationEnc: text('destination_enc').notNull(),
  status: text('status').notNull().default('MANUAL_RECONCILIATION'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  index('payment_connections_business_idx').on(table.businessId),
]);

export const businessesRelations = relations(businesses, ({ many }) => ({
  users: many(users),
  products: many(products),
  customers: many(customers),
  sales: many(sales),
  mpesaTransactions: many(mpesaTransactions),
  expenses: many(expenses),
  invoices: many(invoices),
  auditLogs: many(auditLogs),
}));

export const usersRelations = relations(users, ({ one }) => ({
  business: one(businesses, {
    fields: [users.businessId],
    references: [businesses.id],
  }),
}));

// 11. Per-shop Daraja configuration (multi-tenant). Credentials are AES-GCM encrypted.
export const mpesaConfigs = pgTable('mpesa_configs', {
  id: text('id').primaryKey(),
  businessId: text('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' }),
  shopNumber: text('shop_number').notNull(), // public identifier used in callback URLs
  environment: text('environment').notNull().default('sandbox'), // sandbox | production
  shortcodeType: text('shortcode_type').notNull().default('till'), // till | paybill
  shortcode: text('shortcode').notNull(),
  tillNumber: text('till_number'),
  consumerKeyEnc: text('consumer_key_enc'),
  consumerSecretEnc: text('consumer_secret_enc'),
  passkeyEnc: text('passkey_enc'),
  isActive: boolean('is_active').notNull().default(true),
  c2bRegisteredAt: timestamp('c2b_registered_at'),
  c2bRegisterResponse: jsonb('c2b_register_response'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (table) => [
  uniqueIndex('mpesa_configs_business_idx').on(table.businessId),
  uniqueIndex('mpesa_configs_shop_number_idx').on(table.shopNumber),
]);

// 12. Platform subscription payments (paid to the app owner's till).
export const subscriptionPayments = pgTable('subscription_payments', {
  id: text('id').primaryKey(),
  businessId: text('business_id').references(() => businesses.id, { onDelete: 'set null' }), // null = unassigned C2B
  plan: text('plan'),
  months: integer('months'),
  amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
  method: text('method').notNull(), // STK | C2B | MANUAL
  phone: text('phone'),
  payerName: text('payer_name'),
  checkoutRequestId: text('checkout_request_id'),
  merchantRequestId: text('merchant_request_id'),
  receiptNo: text('receipt_no'),
  billRefNumber: text('bill_ref_number'),
  status: text('status').notNull().default('PENDING'), // PENDING | SUCCESS | FAILED | UNASSIGNED | APPLIED
  resultDesc: text('result_desc'),
  appliedAt: timestamp('applied_at'),
  appliedBy: text('applied_by'),
  rawCallback: jsonb('raw_callback'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (table) => [
  index('sub_pay_business_idx').on(table.businessId),
  index('sub_pay_checkout_idx').on(table.checkoutRequestId),
  uniqueIndex('sub_pay_receipt_idx').on(table.receiptNo),
]);

// Pre-account checkout; only a token hash is retained by the server.
export const signupIntents = pgTable('signup_intents', {
  id: text('id').primaryKey(),
  tokenHash: text('token_hash').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  plan: text('plan').notNull(),
  paymentId: text('payment_id').references(() => subscriptionPayments.id),
  businessId: text('business_id').references(() => businesses.id),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, table => [uniqueIndex('signup_intents_payment_idx').on(table.paymentId)]);
