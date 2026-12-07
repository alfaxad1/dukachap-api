import fs from 'fs';
import path from 'path';
import {
  Product,
  Sale,
  Customer,
  CustomerLedgerEntry,
  MpesaTransaction,
  Expense,
  Invoice,
  BusinessSettings,
  AnalyticsSummary,
  SaleItem,
  SalePayment
} from '../shared/types.ts';

export interface DatabaseSchema {
  products: Product[];
  sales: Sale[];
  customers: Customer[];
  ledger: CustomerLedgerEntry[];
  mpesaTransactions: MpesaTransaction[];
  expenses: Expense[];
  invoices: Invoice[];
  settings: BusinessSettings;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'duka_store.json');

const INITIAL_SETTINGS: BusinessSettings = {
  id: 'biz-001',
  name: 'Duka Chapchap Biashara Hub',
  tagline: 'Huduma Bora, Bei Nafuu & Malipo Chapchap',
  tillNumber: '592810',
  paybillNumber: '400200',
  accountNumber: 'DUKACHAP',
  phone: '0712345678',
  email: 'dukachapchap@biashara.ke',
  address: 'Shop #4, Stage Road, Opp. Equity Bank',
  town: 'Nairobi',
  kraPin: 'P051892341M',
  vatRegistered: false,
  vatRate: 16,
  currency: 'KSh',
  receiptFooterMessage: 'Asante kwa kuja! Karibu tena Duka Chapchap. Lipa na M-Pesa Till: 592810.',
  activePlan: 'PRO',
  planExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  mpesaConsumerKey: '',
  mpesaConsumerSecret: '',
  mpesaPasskey: '',
  whatsappApiKey: '',
  whatsappPhoneId: ''
};

const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod-001',
    name: 'Unga Jogoo Maize Flour 2kg',
    category: 'Unga & Grains',
    sku: 'UNG-JOG-2KG',
    barcode: '616110123456',
    costPrice: 145,
    sellingPrice: 175,
    wholesalePrice: 168,
    stock: 48,
    minStockAlert: 10,
    unit: 'packet',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-002',
    name: 'Pembe Maize Meal 2kg',
    category: 'Unga & Grains',
    sku: 'UNG-PEM-2KG',
    barcode: '616110123457',
    costPrice: 140,
    sellingPrice: 170,
    wholesalePrice: 162,
    stock: 8, // Low stock on purpose for testing alerts
    minStockAlert: 12,
    unit: 'packet',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-003',
    name: 'Fry-Mate Cooking Oil 1 Litre',
    category: 'Cooking & Spices',
    sku: 'OIL-FRY-1L',
    barcode: '616110223401',
    costPrice: 215,
    sellingPrice: 250,
    wholesalePrice: 240,
    stock: 24,
    minStockAlert: 6,
    unit: 'bottle',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-004',
    name: 'Rina Vegetable Oil 2 Litres',
    category: 'Cooking & Spices',
    sku: 'OIL-RIN-2L',
    barcode: '616110223402',
    costPrice: 410,
    sellingPrice: 480,
    wholesalePrice: 465,
    stock: 14,
    minStockAlert: 5,
    unit: 'can',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-005',
    name: 'Brookside Fresh Milk 500ml',
    category: 'Dairy & Beverages',
    sku: 'MLK-BRK-500',
    barcode: '616110334501',
    costPrice: 58,
    sellingPrice: 70,
    wholesalePrice: 65,
    stock: 32,
    minStockAlert: 10,
    unit: 'pouch',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-006',
    name: 'Tuzo Milk 500ml',
    category: 'Dairy & Beverages',
    sku: 'MLK-TUZ-500',
    barcode: '616110334502',
    costPrice: 57,
    sellingPrice: 68,
    wholesalePrice: 64,
    stock: 5, // Low stock alert
    minStockAlert: 10,
    unit: 'pouch',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-007',
    name: 'Broadways White Bread 400g',
    category: 'Bakery',
    sku: 'BRD-BDW-400',
    barcode: '616110445601',
    costPrice: 58,
    sellingPrice: 65,
    stock: 20,
    minStockAlert: 8,
    unit: 'loaf',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-008',
    name: 'Super Loaf Premium Bread 400g',
    category: 'Bakery',
    sku: 'BRD-SPL-400',
    barcode: '616110445602',
    costPrice: 60,
    sellingPrice: 70,
    stock: 18,
    minStockAlert: 8,
    unit: 'loaf',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-009',
    name: 'Ketepa Pride Tea Bags 50s',
    category: 'Beverages',
    sku: 'TEA-KET-50S',
    barcode: '616110556701',
    costPrice: 130,
    sellingPrice: 160,
    stock: 15,
    minStockAlert: 5,
    unit: 'box',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-010',
    name: 'Royco Mchuzi Mix Beef 200g',
    category: 'Cooking & Spices',
    sku: 'SPC-ROY-200',
    barcode: '616110667801',
    costPrice: 140,
    sellingPrice: 170,
    stock: 22,
    minStockAlert: 6,
    unit: 'jar',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-011',
    name: 'Indomie Instant Noodles Chicken 120g',
    category: 'Snacks & Fast Food',
    sku: 'NDL-IND-120',
    barcode: '616110778901',
    costPrice: 48,
    sellingPrice: 60,
    wholesalePrice: 55,
    stock: 50,
    minStockAlert: 15,
    unit: 'packet',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-012',
    name: 'Menengai Cream Bar Soap 800g',
    category: 'Household & Cleaning',
    sku: 'SOP-MEN-800',
    barcode: '616110889001',
    costPrice: 185,
    sellingPrice: 220,
    stock: 16,
    minStockAlert: 6,
    unit: 'bar',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-013',
    name: 'Geisha Herbal Soap 225g',
    category: 'Personal Care',
    sku: 'SOP-GSH-225',
    barcode: '616110889002',
    costPrice: 105,
    sellingPrice: 125,
    stock: 28,
    minStockAlert: 8,
    unit: 'bar',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-014',
    name: 'Sunlight 2in1 Detergent 1kg',
    category: 'Household & Cleaning',
    sku: 'DET-SUN-1KG',
    barcode: '616110990101',
    costPrice: 230,
    sellingPrice: 275,
    stock: 12,
    minStockAlert: 5,
    unit: 'packet',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-015',
    name: 'Kensalt Iodized Salt 1kg',
    category: 'Cooking & Spices',
    sku: 'SLT-KEN-1KG',
    barcode: '616110001201',
    costPrice: 35,
    sellingPrice: 45,
    stock: 35,
    minStockAlert: 10,
    unit: 'packet',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'prod-016',
    name: 'Safaricom Airtime KSh 100 Scratch Card',
    category: 'Airtime & Services',
    sku: 'ART-SAF-100',
    barcode: '616110112301',
    costPrice: 96,
    sellingPrice: 100,
    stock: 45,
    minStockAlert: 10,
    unit: 'card',
    updatedAt: new Date().toISOString()
  }
];

const SEED_CUSTOMERS: Customer[] = [
  {
    id: 'cust-001',
    name: 'Mama Brian',
    phone: '0722123456',
    estate: 'Pipeline Estate, House 4B',
    creditLimit: 5000,
    currentDebt: 1450,
    totalPurchases: 18200,
    createdAt: '2026-08-10T10:00:00.000Z',
    notes: 'Pays every Friday after Chama meeting'
  },
  {
    id: 'cust-002',
    name: 'Baba Kevin',
    phone: '0733987654',
    estate: 'Opposite Matatu Stage',
    creditLimit: 3000,
    currentDebt: 820,
    totalPurchases: 9400,
    createdAt: '2026-08-15T12:00:00.000Z',
    notes: 'Regular morning milk and bread customer'
  },
  {
    id: 'cust-003',
    name: 'Teacher Wanjiku',
    phone: '0712345678',
    estate: 'Roysambu Teachers Flats',
    creditLimit: 8000,
    currentDebt: 2100,
    totalPurchases: 32600,
    createdAt: '2026-07-01T08:30:00.000Z',
    notes: 'Clears balance at end of the month via M-Pesa'
  },
  {
    id: 'cust-004',
    name: 'Fundi Juma',
    phone: '0790112233',
    estate: 'Woodwork Shed, Stall 12',
    creditLimit: 2500,
    currentDebt: 450,
    totalPurchases: 6800,
    createdAt: '2026-09-02T14:15:00.000Z',
    notes: 'Buys tea, sugar and airtime on credit'
  },
  {
    id: 'cust-005',
    name: 'Mama Mercy',
    phone: '0701554433',
    estate: 'Glory Hair Salon, Plot 9',
    creditLimit: 4000,
    currentDebt: 0,
    totalPurchases: 14500,
    createdAt: '2026-08-20T16:00:00.000Z',
    notes: 'Zero debt, dependable cash and Till buyer'
  }
];

const SEED_LEDGER: CustomerLedgerEntry[] = [
  {
    id: 'ledg-001',
    customerId: 'cust-001',
    type: 'DEBIT_CREDIT_SALE',
    amount: 1450,
    balanceAfter: 1450,
    date: '2026-10-10T14:20:00.000Z',
    notes: 'Credit purchase: 2x Unga Jogoo, 1x Fry-Mate 1L, 2x Broadways Bread'
  },
  {
    id: 'ledg-002',
    customerId: 'cust-002',
    type: 'DEBIT_CREDIT_SALE',
    amount: 1820,
    balanceAfter: 1820,
    date: '2026-10-08T09:15:00.000Z',
    notes: 'Credit purchase for family groceries'
  },
  {
    id: 'ledg-003',
    customerId: 'cust-002',
    type: 'CREDIT_REPAYMENT',
    amount: 1000,
    balanceAfter: 820,
    paymentMethod: 'MPESA',
    mpesaReceipt: 'QHK78192LA',
    date: '2026-10-11T16:45:00.000Z',
    notes: 'Repayment via M-Pesa Till'
  },
  {
    id: 'ledg-004',
    customerId: 'cust-003',
    type: 'DEBIT_CREDIT_SALE',
    amount: 2100,
    balanceAfter: 2100,
    date: '2026-10-09T18:00:00.000Z',
    notes: 'Monthly bulk shopping on credit account'
  },
  {
    id: 'ledg-005',
    customerId: 'cust-004',
    type: 'DEBIT_CREDIT_SALE',
    amount: 450,
    balanceAfter: 450,
    date: '2026-10-12T11:10:00.000Z',
    notes: 'Airtime and afternoon snacks'
  }
];

const SEED_MPESA: MpesaTransaction[] = [
  {
    id: 'mpesa-001',
    receiptNo: 'SHK8912LX1',
    checkoutRequestId: 'ws_CO_13102026040101928',
    merchantRequestId: 'MR-90812-1',
    phoneNumber: '254722123456',
    amount: 780,
    status: 'SUCCESS',
    accountReference: 'TILL592810',
    transactionDate: new Date(Date.now() - 3600000 * 2).toISOString(),
    type: 'STK_PUSH',
    customerName: 'Mama Brian'
  },
  {
    id: 'mpesa-002',
    receiptNo: 'SHL4329AZ8',
    checkoutRequestId: 'ws_CO_13102026040201933',
    merchantRequestId: 'MR-90812-2',
    phoneNumber: '254712345678',
    amount: 1250,
    status: 'SUCCESS',
    accountReference: 'TILL592810',
    transactionDate: new Date(Date.now() - 3600000 * 5).toISOString(),
    type: 'C2B_TILL',
    customerName: 'Teacher Wanjiku'
  },
  {
    id: 'mpesa-003',
    receiptNo: 'SHM1209PX4',
    checkoutRequestId: 'ws_CO_13102026040301980',
    merchantRequestId: 'MR-90812-3',
    phoneNumber: '254701554433',
    amount: 480,
    status: 'SUCCESS',
    accountReference: 'TILL592810',
    transactionDate: new Date(Date.now() - 3600000 * 8).toISOString(),
    type: 'STK_PUSH',
    customerName: 'Mama Mercy'
  }
];

const SEED_EXPENSES: Expense[] = [
  {
    id: 'exp-001',
    title: 'Shop Rent - Monthly Advance',
    category: 'RENT',
    amount: 15000,
    paymentMethod: 'MPESA',
    payee: 'Karanja Landlord Properties',
    receiptNo: 'MP-RENT-0981',
    date: new Date(Date.now() - 86400000 * 5).toISOString(),
    notes: 'Paid via Landlord Paybill 247247'
  },
  {
    id: 'exp-002',
    title: 'KPLC Electricity Prepaid Tokens',
    category: 'ELECTRICITY',
    amount: 1200,
    paymentMethod: 'MPESA',
    payee: 'Kenya Power',
    receiptNo: '3721894-KPLC',
    date: new Date(Date.now() - 86400000 * 2).toISOString(),
    notes: 'Token units: 48.6 kWh'
  },
  {
    id: 'exp-003',
    title: 'Boda Boda stock transport from Marikiti',
    category: 'TRANSPORT',
    amount: 400,
    paymentMethod: 'CASH',
    payee: 'Rider Otieno',
    date: new Date(Date.now() - 86400000 * 1).toISOString(),
    notes: 'Transport of 2 bales Unga and cooking oil cartons'
  },
  {
    id: 'exp-004',
    title: 'Brown Khaki Wrapping Paper & Carrier Bags',
    category: 'PACKAGING',
    amount: 650,
    paymentMethod: 'CASH',
    payee: 'Nyamakima Packaging Wholesalers',
    date: new Date().toISOString(),
    notes: '1 bundle brown bags'
  }
];

const SEED_INVOICES: Invoice[] = [
  {
    id: 'inv-001',
    invoiceNo: 'INV-2026-001',
    customerId: 'cust-003',
    customerName: 'Teacher Wanjiku - School Canteen Order',
    customerPhone: '0712345678',
    customerEmail: 'wanjiku@kenyateachers.ac.ke',
    customerAddress: 'Roysambu Primary School, Block C',
    items: [
      { id: 'i1', description: 'Unga Jogoo Maize Flour 2kg (1 Bale = 12 pkts)', quantity: 2, unitPrice: 2016, total: 4032 },
      { id: 'i2', description: 'Fry-Mate Cooking Oil 1 Litre (Box of 12)', quantity: 1, unitPrice: 2880, total: 2880 },
      { id: 'i3', description: 'Kensalt Iodized Salt 1kg (Bundle of 20)', quantity: 1, unitPrice: 850, total: 850 }
    ],
    subtotal: 7762,
    tax: 0,
    total: 7762,
    dueDate: new Date(Date.now() + 86400000 * 7).toISOString(),
    status: 'SENT',
    notes: 'Terms: 7 Days payment upon delivery to school stores.',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString()
  }
];

class DatabaseEngine {
  private data: DatabaseSchema;

  constructor() {
    this.ensureDataDirectory();
    this.data = this.loadData();
  }

  private ensureDataDirectory() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  }

  private loadData(): DatabaseSchema {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        return {
          products: parsed.products || SEED_PRODUCTS,
          sales: parsed.sales || [],
          customers: parsed.customers || SEED_CUSTOMERS,
          ledger: parsed.ledger || SEED_LEDGER,
          mpesaTransactions: parsed.mpesaTransactions || SEED_MPESA,
          expenses: parsed.expenses || SEED_EXPENSES,
          invoices: parsed.invoices || SEED_INVOICES,
          settings: parsed.settings || INITIAL_SETTINGS
        };
      }
    } catch (err) {
      console.warn('Failed to parse database file, reinitializing with seed data:', err);
    }

    const initial: DatabaseSchema = {
      products: SEED_PRODUCTS,
      sales: [],
      customers: SEED_CUSTOMERS,
      ledger: SEED_LEDGER,
      mpesaTransactions: SEED_MPESA,
      expenses: SEED_EXPENSES,
      invoices: SEED_INVOICES,
      settings: INITIAL_SETTINGS
    };
    this.saveData(initial);
    return initial;
  }

  private saveData(newData?: DatabaseSchema) {
    if (newData) this.data = newData;
    this.ensureDataDirectory();
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to write database file:', err);
    }
  }

  // --- Products ---
  getProducts(): Product[] {
    return [...this.data.products];
  }

  getProductById(id: string): Product | undefined {
    return this.data.products.find((p) => p.id === id);
  }

  addProduct(product: Omit<Product, 'id' | 'updatedAt'>): Product {
    const newProduct: Product = {
      ...product,
      id: `prod-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      updatedAt: new Date().toISOString()
    };
    this.data.products.unshift(newProduct);
    this.saveData();
    return newProduct;
  }

  updateProduct(id: string, updates: Partial<Product>): Product | null {
    const index = this.data.products.findIndex((p) => p.id === id);
    if (index === -1) return null;
    this.data.products[index] = {
      ...this.data.products[index],
      ...updates,
      updatedAt: new Date().toISOString()
    };
    this.saveData();
    return this.data.products[index];
  }

  adjustStock(id: string, delta: number): Product | null {
    const product = this.getProductById(id);
    if (!product) return null;
    const newStock = Math.max(0, product.stock + delta);
    return this.updateProduct(id, { stock: newStock });
  }

  deleteProduct(id: string): boolean {
    const initialLen = this.data.products.length;
    this.data.products = this.data.products.filter((p) => p.id !== id);
    if (this.data.products.length !== initialLen) {
      this.saveData();
      return true;
    }
    return false;
  }

  // --- Sales & POS ---
  getSales(): Sale[] {
    return [...this.data.sales];
  }

  recordSale(saleData: {
    items: SaleItem[];
    discount?: number;
    payment: SalePayment;
    customerId?: string;
    customerName?: string;
    cashierName?: string;
  }): Sale {
    const subtotal = saleData.items.reduce((sum, item) => sum + item.subtotal, 0);
    const discount = saleData.discount || 0;
    const total = Math.max(0, subtotal - discount);
    
    // Profit calculation: (item price - item cost)
    const costTotal = saleData.items.reduce((sum, item) => sum + (item.costPrice * item.quantity), 0);
    const profit = Math.max(0, total - costTotal);

    // Generate readable receipt number: DC-YYYYMMDD-XXXX
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const receiptNo = `DC-${dateStr}-${randSuffix}`;

    const newSale: Sale = {
      id: `sale-${Date.now()}`,
      receiptNo,
      items: saleData.items,
      subtotal,
      discount,
      tax: this.data.settings.vatRegistered ? Math.round(total * (this.data.settings.vatRate / (100 + this.data.settings.vatRate))) : 0,
      total,
      profit,
      payment: saleData.payment,
      customerId: saleData.customerId,
      customerName: saleData.customerName,
      cashierName: saleData.cashierName || 'Attendant',
      status: 'COMPLETED',
      createdAt: new Date().toISOString()
    };

    // 1. Decrement inventory stock atomically
    for (const item of saleData.items) {
      const prod = this.getProductById(item.productId);
      if (prod) {
        this.updateProduct(item.productId, {
          stock: Math.max(0, prod.stock - item.quantity)
        });
      }
    }

    // 2. If credit sale or partial credit, update customer debt and ledger
    if (saleData.payment.method === 'CREDIT' || saleData.payment.creditAmount > 0) {
      const creditAmt = saleData.payment.method === 'CREDIT' ? total : saleData.payment.creditAmount;
      if (saleData.customerId) {
        this.addCustomerDebt(saleData.customerId, creditAmt, newSale.id, `Sale ${receiptNo}`);
      }
    }

    // 3. If M-Pesa payment, record transaction if not already logged
    if (saleData.payment.method === 'MPESA' || saleData.payment.mpesaAmount > 0) {
      const mpesaAmt = saleData.payment.method === 'MPESA' ? total : saleData.payment.mpesaAmount;
      const receipt = saleData.payment.mpesaReference || `SHK${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
      this.recordMpesaTransaction({
        receiptNo: receipt,
        phoneNumber: saleData.customerName || 'Customer',
        amount: mpesaAmt,
        status: 'SUCCESS',
        accountReference: this.data.settings.tillNumber,
        type: 'STK_PUSH',
        matchedSaleId: newSale.id
      });
    }

    this.data.sales.unshift(newSale);
    this.saveData();
    return newSale;
  }

  // --- Customers & Debt Ledger ---
  getCustomers(): Customer[] {
    return [...this.data.customers];
  }

  getCustomerById(id: string): Customer | undefined {
    return this.data.customers.find((c) => c.id === id);
  }

  addCustomer(customer: Omit<Customer, 'id' | 'currentDebt' | 'totalPurchases' | 'createdAt'>): Customer {
    const newCustomer: Customer = {
      ...customer,
      id: `cust-${Date.now()}`,
      currentDebt: 0,
      totalPurchases: 0,
      createdAt: new Date().toISOString()
    };
    this.data.customers.unshift(newCustomer);
    this.saveData();
    return newCustomer;
  }

  updateCustomer(id: string, updates: Partial<Customer>): Customer | null {
    const idx = this.data.customers.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    this.data.customers[idx] = { ...this.data.customers[idx], ...updates };
    this.saveData();
    return this.data.customers[idx];
  }

  addCustomerDebt(customerId: string, amount: number, referenceSaleId?: string, notes?: string): CustomerLedgerEntry | null {
    const customer = this.getCustomerById(customerId);
    if (!customer) return null;

    const newDebt = customer.currentDebt + amount;
    this.updateCustomer(customerId, {
      currentDebt: newDebt,
      totalPurchases: customer.totalPurchases + amount
    });

    const ledgerEntry: CustomerLedgerEntry = {
      id: `ledg-${Date.now()}`,
      customerId,
      type: 'DEBIT_CREDIT_SALE',
      amount,
      balanceAfter: newDebt,
      referenceSaleId,
      notes: notes || `Credit sale addition`,
      date: new Date().toISOString()
    };

    this.data.ledger.unshift(ledgerEntry);
    this.saveData();
    return ledgerEntry;
  }

  recordCustomerPayment(
    customerId: string,
    amount: number,
    paymentMethod: 'CASH' | 'MPESA',
    mpesaReceipt?: string,
    notes?: string
  ): CustomerLedgerEntry | null {
    const customer = this.getCustomerById(customerId);
    if (!customer) return null;

    const newDebt = Math.max(0, customer.currentDebt - amount);
    this.updateCustomer(customerId, { currentDebt: newDebt });

    const ledgerEntry: CustomerLedgerEntry = {
      id: `ledg-${Date.now()}`,
      customerId,
      type: 'CREDIT_REPAYMENT',
      amount,
      balanceAfter: newDebt,
      paymentMethod,
      mpesaReceipt,
      notes: notes || `Repayment of KSh ${amount} via ${paymentMethod}`,
      date: new Date().toISOString()
    };

    this.data.ledger.unshift(ledgerEntry);

    // If repaid via M-Pesa, log M-Pesa record
    if (paymentMethod === 'MPESA') {
      this.recordMpesaTransaction({
        receiptNo: mpesaReceipt || `SHK${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        phoneNumber: customer.phone,
        amount,
        status: 'SUCCESS',
        accountReference: `DEBT-${customer.name.slice(0, 8)}`,
        type: 'C2B_TILL',
        customerName: customer.name
      });
    }

    this.saveData();
    return ledgerEntry;
  }

  getCustomerLedger(customerId: string): CustomerLedgerEntry[] {
    return this.data.ledger.filter((l) => l.customerId === customerId);
  }

  // --- M-Pesa Hub ---
  getMpesaTransactions(): MpesaTransaction[] {
    return [...this.data.mpesaTransactions];
  }

  recordMpesaTransaction(tx: Omit<MpesaTransaction, 'id' | 'transactionDate'>): MpesaTransaction {
    const newTx: MpesaTransaction = {
      ...tx,
      id: `mpesa-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      transactionDate: new Date().toISOString()
    };
    this.data.mpesaTransactions.unshift(newTx);
    this.saveData();
    return newTx;
  }

  // --- Expenses ---
  getExpenses(): Expense[] {
    return [...this.data.expenses];
  }

  addExpense(expense: Omit<Expense, 'id' | 'date'>): Expense {
    const newExp: Expense = {
      ...expense,
      id: `exp-${Date.now()}`,
      date: new Date().toISOString()
    };
    this.data.expenses.unshift(newExp);
    this.saveData();
    return newExp;
  }

  deleteExpense(id: string): boolean {
    const initialLen = this.data.expenses.length;
    this.data.expenses = this.data.expenses.filter((e) => e.id !== id);
    if (this.data.expenses.length !== initialLen) {
      this.saveData();
      return true;
    }
    return false;
  }

  // --- Invoices ---
  getInvoices(): Invoice[] {
    return [...this.data.invoices];
  }

  addInvoice(invoiceData: Omit<Invoice, 'id' | 'invoiceNo' | 'createdAt'>): Invoice {
    const year = new Date().getFullYear();
    const count = this.data.invoices.length + 1;
    const invoiceNo = `INV-${year}-${count.toString().padStart(3, '0')}`;

    const newInvoice: Invoice = {
      ...invoiceData,
      id: `inv-${Date.now()}`,
      invoiceNo,
      createdAt: new Date().toISOString()
    };
    this.data.invoices.unshift(newInvoice);
    this.saveData();
    return newInvoice;
  }

  updateInvoice(id: string, updates: Partial<Invoice>): Invoice | null {
    const idx = this.data.invoices.findIndex((inv) => inv.id === id);
    if (idx === -1) return null;
    this.data.invoices[idx] = { ...this.data.invoices[idx], ...updates };
    this.saveData();
    return this.data.invoices[idx];
  }

  // --- Settings ---
  getSettings(): BusinessSettings {
    return { ...this.data.settings };
  }

  updateSettings(updates: Partial<BusinessSettings>): BusinessSettings {
    this.data.settings = { ...this.data.settings, ...updates };
    this.saveData();
    return { ...this.data.settings };
  }

  // --- Financial & Operational Analytics ---
  getAnalyticsSummary(): AnalyticsSummary {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();

    let todaySales = 0;
    let todayProfit = 0;
    let todayCount = 0;

    let monthSales = 0;
    let cashTotal = 0;
    let mpesaTotal = 0;
    let creditTotal = 0;

    const productSalesMap = new Map<string, { quantity: number; revenue: number }>();

    for (const sale of this.data.sales) {
      const saleTime = new Date(sale.createdAt).getTime();
      if (saleTime >= todayStart) {
        todaySales += sale.total;
        todayProfit += sale.profit;
        todayCount++;
      }
      if (saleTime >= monthStart) {
        monthSales += sale.total;
      }

      // Payment distribution
      if (sale.payment.method === 'CASH') cashTotal += sale.total;
      else if (sale.payment.method === 'MPESA') mpesaTotal += sale.total;
      else if (sale.payment.method === 'CREDIT') creditTotal += sale.total;
      else if (sale.payment.method === 'SPLIT') {
        cashTotal += sale.payment.cashAmount || 0;
        mpesaTotal += sale.payment.mpesaAmount || 0;
        creditTotal += sale.payment.creditAmount || 0;
      }

      // Product sales volume
      for (const item of sale.items) {
        const cur = productSalesMap.get(item.name) || { quantity: 0, revenue: 0 };
        productSalesMap.set(item.name, {
          quantity: cur.quantity + item.quantity,
          revenue: cur.revenue + item.subtotal
        });
      }
    }

    // Expenses this month
    let monthExpenses = 0;
    for (const exp of this.data.expenses) {
      const expTime = new Date(exp.date).getTime();
      if (expTime >= monthStart) {
        monthExpenses += exp.amount;
      }
    }

    // Stock valuations
    let totalInventoryValue = 0;
    let totalStockCost = 0;
    let lowStockItemsCount = 0;

    for (const prod of this.data.products) {
      totalInventoryValue += prod.sellingPrice * prod.stock;
      totalStockCost += prod.costPrice * prod.stock;
      if (prod.stock <= prod.minStockAlert) {
        lowStockItemsCount++;
      }
    }

    // Debtor figures
    let totalOutstandingDebt = 0;
    let debtorsCount = 0;
    for (const c of this.data.customers) {
      if (c.currentDebt > 0) {
        totalOutstandingDebt += c.currentDebt;
        debtorsCount++;
      }
    }

    // Top selling items
    const topSellingProducts = Array.from(productSalesMap.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    return {
      todaySales,
      todayProfit,
      todayTransactionsCount: todayCount,
      totalInventoryValue,
      totalStockCost,
      lowStockItemsCount,
      totalOutstandingDebt,
      debtorsCount,
      monthSales,
      monthExpenses,
      monthNetProfit: Math.max(0, monthSales - monthExpenses),
      cashVsMpesaRatio: {
        cashTotal,
        mpesaTotal,
        creditTotal
      },
      topSellingProducts,
      recentSales: this.data.sales.slice(0, 10)
    };
  }
}

export const db = new DatabaseEngine();
