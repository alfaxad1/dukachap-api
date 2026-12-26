export type PaymentMethod = 'CASH' | 'MPESA' | 'CREDIT' | 'SPLIT';

export interface Product {
  id: string;
  name: string;
  category: string;
  sku: string;
  barcode: string;
  costPrice: number;
  sellingPrice: number;
  wholesalePrice?: number;
  stock: number;
  minStockAlert: number;
  unit: string; // 'pcs', 'kg', 'packet', 'litre', 'bale', 'box'
  imageUrl?: string;
  updatedAt: string;
}

export interface CartItem {
  product: Product;
  quantity: number;
  appliedDiscount: number;
  customPrice?: number;
  note?: string;
}

export interface SalePayment {
  method: PaymentMethod;
  cashAmount: number;
  mpesaAmount: number;
  creditAmount: number;
  mpesaReference?: string;
  customerId?: string;
  customerName?: string;
}

export interface SaleItem {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  subtotal: number;
}

export interface Sale {
  id: string;
  receiptNo: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  profit: number;
  payment: SalePayment;
  customerId?: string;
  customerName?: string;
  cashierName: string;
  status: 'COMPLETED' | 'CANCELLED' | 'REFUNDED';
  isOffline?: boolean;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  estate?: string;
  nationalId?: string;
  creditLimit: number;
  currentDebt: number;
  totalPurchases: number;
  createdAt: string;
  notes?: string;
}

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  type: 'DEBIT_CREDIT_SALE' | 'CREDIT_REPAYMENT';
  amount: number;
  balanceAfter: number;
  referenceSaleId?: string;
  paymentMethod?: 'CASH' | 'MPESA';
  mpesaReceipt?: string;
  notes?: string;
  date: string;
}

export interface MpesaTransaction {
  id: string;
  checkoutRequestId?: string;
  merchantRequestId?: string;
  receiptNo: string;
  phoneNumber: string;
  amount: number;
  status: 'SUCCESS' | 'PENDING' | 'FAILED';
  accountReference: string;
  transactionDate: string;
  type: 'STK_PUSH' | 'C2B_TILL' | 'C2B_PAYBILL';
  customerName?: string;
  matchedSaleId?: string;
}

export type ExpenseCategory = 
  | 'STOCK' 
  | 'RENT' 
  | 'ELECTRICITY' 
  | 'SALARIES' 
  | 'TRANSPORT' 
  | 'KANJO_LICENSES' 
  | 'PACKAGING' 
  | 'MISC';

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  paymentMethod: 'CASH' | 'MPESA';
  payee?: string;
  receiptNo?: string;
  date: string;
  notes?: string;
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  customerAddress?: string;
  items: InvoiceItem[];
  subtotal: number;
  tax: number;
  total: number;
  dueDate: string;
  status: 'DRAFT' | 'SENT' | 'PAID' | 'OVERDUE';
  notes?: string;
  createdAt: string;
}

export type PlanType = 'STARTER' | 'PRO' | 'MULTI_BRANCH' | 'TRIAL' | 'ENTERPRISE' | 'CUSTOM_ESSENTIAL' | 'CUSTOM_GROWTH' | 'CUSTOM_SCALE';

export interface BusinessSettings {
  id: string;
  name: string;
  tagline: string;
  tillNumber: string;
  paybillNumber: string;
  accountNumber: string;
  bankName?: string;
  bankAccountName?: string;
  preferredPaymentMethod?: 'MPESA_TILL' | 'MPESA_PAYBILL' | 'BANK_TRANSFER';
  phone: string;
  email: string;
  address: string;
  town: string;
  kraPin?: string;
  vatRegistered: boolean;
  vatRate: number;
  currency: string;
  receiptFooterMessage: string;
  activePlan: PlanType;
  planExpiresAt: string;
  industryCode?: string;
  businessType?: string;
  businessSize?: string;
  configuration?: Record<string, unknown>;
  subscriptionStatus?: string;
  mpesaConsumerKey?: string;
  mpesaConsumerSecret?: string;
  mpesaPasskey?: string;
  whatsappApiKey?: string;
  whatsappPhoneId?: string;
}

export interface UserSession {
  id: string;
  name: string;
  role: 'OWNER' | 'MANAGER' | 'CASHIER';
  pin: string;
}

export interface CopilotMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actionSuggestions?: string[];
}

export interface AnalyticsSummary {
  todaySales: number;
  todayProfit: number;
  todayTransactionsCount: number;
  totalInventoryValue: number;
  totalStockCost: number;
  lowStockItemsCount: number;
  totalOutstandingDebt: number;
  debtorsCount: number;
  monthSales: number;
  monthExpenses: number;
  monthNetProfit: number;
  cashVsMpesaRatio: {
    cashTotal: number;
    mpesaTotal: number;
    creditTotal: number;
  };
  topSellingProducts: {
    name: string;
    quantity: number;
    revenue: number;
  }[];
  recentSales: Sale[];
}
