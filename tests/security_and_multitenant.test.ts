import http from 'http';

function makeRequest(
  options: http.RequestOptions,
  postData?: any
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let parsed = data;
        try {
          parsed = JSON.parse(data);
        } catch {}
        resolve({ status: res.statusCode || 0, headers: res.headers, body: parsed });
      });
    });

    req.on('error', reject);

    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function runAllTests() {
  console.log('================================================================');
  console.log('DUKA CHAPCHAP SME OS: SECURITY & MULTI-TENANT AUTOMATED QA SUITE');
  console.log('================================================================\n');

  let passedTests = 0;
  let totalTests = 0;

  function assert(condition: boolean, testName: string, details?: string) {
    totalTests++;
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passedTests++;
    } else {
      console.error(`  [FAIL] ${testName}`);
      if (details) console.error(`         Reason: ${details}`);
    }
  }

  // -------------------------------------------------------------------------
  // TEST SUITE 1: Unauthenticated Requests Rejection
  // -------------------------------------------------------------------------
  console.log('--- TEST SUITE 1: Authentication & Sensitive Endpoint Protection ---');

  const unauthProducts = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
  });
  assert(
    unauthProducts.status === 401,
    'GET /api/products rejects unauthenticated requests with 401',
    `Received status ${unauthProducts.status}`
  );

  const unauthSales = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/sales',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
    { total: 100 }
  );
  assert(
    unauthSales.status === 401,
    'POST /api/sales rejects unauthenticated requests with 401',
    `Received status ${unauthSales.status}`
  );

  const unauthSettings = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/settings',
    method: 'GET',
  });
  assert(
    unauthSettings.status === 401,
    'GET /api/settings rejects unauthenticated requests with 401',
    `Received status ${unauthSettings.status}`
  );

  const unauthAnalytics = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/analytics',
    method: 'GET',
  });
  assert(
    unauthAnalytics.status === 401,
    'GET /api/analytics rejects unauthenticated requests with 401',
    `Received status ${unauthAnalytics.status}`
  );

  const unauthAudit = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/audit-logs',
    method: 'GET',
  });
  assert(
    unauthAudit.status === 401,
    'GET /api/audit-logs rejects unauthenticated requests with 401',
    `Received status ${unauthAudit.status}`
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 2: Server-Enforced Role-Based Access Control (Cashier vs Owner)
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 2: Role-Based Authorization (Cashier vs Owner) ---');

  // Login as Cashier Kiprono (PIN 0000)
  const cashierLogin = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/auth/pin-login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
    { pin: '0000', staffId: 'usr-3' }
  );
  assert(
    cashierLogin.status === 200 && cashierLogin.body.user.role === 'CASHIER',
    'Server authenticates Cashier with valid PIN and issues role=CASHIER token'
  );
  const cashierToken = cashierLogin.body.token;

  // Cashier can read products
  const cashierProducts = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: { Authorization: `Bearer ${cashierToken}` },
  });
  assert(
    cashierProducts.status === 200 && Array.isArray(cashierProducts.body),
    'Cashier is permitted to read product catalog'
  );

  // Cashier CANNOT update settings
  const cashierUpdateSettings = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/settings',
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${cashierToken}`,
        'Content-Type': 'application/json',
      },
    },
    { tillNumber: '999999' }
  );
  assert(
    cashierUpdateSettings.status === 403,
    'Cashier CANNOT update shop settings or Till numbers (403 Forbidden)',
    `Status: ${cashierUpdateSettings.status}`
  );

  // Cashier CANNOT view expenses
  const cashierExpenses = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/expenses',
    method: 'GET',
    headers: { Authorization: `Bearer ${cashierToken}` },
  });
  assert(
    cashierExpenses.status === 403,
    'Cashier CANNOT view business expenses (403 Forbidden)',
    `Status: ${cashierExpenses.status}`
  );

  // Cashier CANNOT view business profit / analytics
  const cashierAnalytics = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/analytics',
    method: 'GET',
    headers: { Authorization: `Bearer ${cashierToken}` },
  });
  assert(
    cashierAnalytics.status === 403,
    'Cashier CANNOT access overall business profit or analytics (403 Forbidden)',
    `Status: ${cashierAnalytics.status}`
  );

  // Cashier CANNOT delete products
  const cashierDeleteProd = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products/prod-001',
    method: 'DELETE',
    headers: { Authorization: `Bearer ${cashierToken}` },
  });
  assert(
    cashierDeleteProd.status === 403,
    'Cashier CANNOT delete inventory products (403 Forbidden)',
    `Status: ${cashierDeleteProd.status}`
  );

  // Cashier CANNOT access audit logs
  const cashierAudit = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/audit-logs',
    method: 'GET',
    headers: { Authorization: `Bearer ${cashierToken}` },
  });
  assert(
    cashierAudit.status === 403,
    'Cashier CANNOT access security audit logs (403 Forbidden)',
    `Status: ${cashierAudit.status}`
  );

  // Login as Owner Wanjohi (PIN 1234)
  const ownerLogin = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/auth/pin-login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
    { pin: '1234', staffId: 'usr-1' }
  );
  assert(
    ownerLogin.status === 200 && ownerLogin.body.user.role === 'OWNER',
    'Server authenticates Owner with valid PIN and issues role=OWNER token'
  );
  const ownerToken = ownerLogin.body.token;

  // Owner can read analytics and audit logs
  const ownerAnalytics = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/analytics',
    method: 'GET',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert(
    ownerAnalytics.status === 200 && ownerAnalytics.body.todaySales !== undefined,
    'Owner has full access to analytics and net profit reports'
  );

  const ownerAudit = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/audit-logs',
    method: 'GET',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert(
    ownerAudit.status === 200 && Array.isArray(ownerAudit.body),
    'Owner has full access to security audit logs'
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 3: Multi-Tenant Architecture & Business Isolation
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 3: Multi-Tenant Business Isolation (Shop A vs Shop B) ---');

  // Login as Owner of Shop B (Mama Mboga Fresh Mart, PIN 5555)
  const shop2Login = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/auth/pin-login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
    { pin: '5555', staffId: 'usr-shop2-owner' }
  );
  assert(
    shop2Login.status === 200 && shop2Login.body.user.businessId === 'biz-002',
    'Shop B Owner authenticated successfully with businessId=biz-002'
  );
  const shop2Token = shop2Login.body.token;

  // Shop A lists products
  const shopAProducts = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const shopAProductIds = shopAProducts.body.map((p: any) => p.id);
  assert(
    shopAProductIds.includes('prod-001') && !shopAProductIds.includes('prod-shop2-001'),
    'Shop A only sees its own products (prod-001) and zero products from Shop B'
  );

  // Shop B lists products
  const shopBProducts = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: { Authorization: `Bearer ${shop2Token}` },
  });
  const shopBProductIds = shopBProducts.body.map((p: any) => p.id);
  assert(
    shopBProductIds.includes('prod-shop2-001') && !shopBProductIds.includes('prod-001'),
    'Shop B only sees its own products (Sukuma Wiki) and zero products from Shop A'
  );

  // Shop A attempts to update or delete Shop B's product by guessing ID
  const crossTenantDelete = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products/prod-shop2-001',
    method: 'DELETE',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert(
    crossTenantDelete.status === 404,
    'Shop A CANNOT delete Shop B product by guessing ID (returns 404 Not Found)',
    `Status: ${crossTenantDelete.status}`
  );

  // Shop A attempts to manipulate header `X-Business-Id: biz-002`
  const spoofHeaderReq = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: {
      Authorization: `Bearer ${ownerToken}`,
      'X-Business-Id': 'biz-002',
    },
  });
  const spoofedIds = spoofHeaderReq.body.map((p: any) => p.id);
  assert(
    !spoofedIds.includes('prod-shop2-001'),
    'Server completely ignores client spoofed business ID headers; derived strictly from authenticated token'
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 4: Safe Transactions, Idempotency & Stock Deductions
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 4: Safe Transactions & Idempotency Enforcement ---');

  // Check initial stock of prod-001
  const initialProdRes = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const initialProd = initialProdRes.body.find((p: any) => p.id === 'prod-001');
  const initialStock = initialProd.stock;

  const testIdempotencyKey = `qa-idemp-${Date.now()}`;
  const salePayload = {
    idempotencyKey: testIdempotencyKey,
    items: [
      {
        productId: 'prod-001',
        name: 'Unga Jogoo Maize Flour 2kg',
        quantity: 2,
        unitPrice: 175,
        costPrice: 145,
        subtotal: 350,
      },
    ],
    subtotal: 350,
    discount: 0,
    tax: 0,
    total: 350,
    payment: {
      method: 'CASH',
      cashAmount: 350,
      mpesaAmount: 0,
      creditAmount: 0,
    },
  };

  // First submission
  const firstSale = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/sales',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
    },
    salePayload
  );
  assert(
    firstSale.status === 201 && firstSale.body.receiptNo,
    `Initial sale created successfully (Receipt: ${firstSale.body?.receiptNo})`
  );

  // Stock check after first submission
  const stockAfter1Res = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const stockAfter1 = stockAfter1Res.body.find((p: any) => p.id === 'prod-001').stock;
  assert(
    stockAfter1 === initialStock - 2,
    `Inventory stock correctly deducted by 2 (Initial: ${initialStock}, Now: ${stockAfter1})`
  );

  // Retry submission with the EXACT same idempotency key
  const duplicateSale = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/sales',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
    },
    salePayload
  );
  assert(
    duplicateSale.status === 200 && duplicateSale.body._idempotentReplay === true,
    'Retrying exact same sale request returns existing sale with _idempotentReplay flag'
  );
  assert(
    duplicateSale.body.receiptNo === firstSale.body.receiptNo,
    'Duplicate response matches original receipt number'
  );

  // Stock check after duplicate submission
  const stockAfterDupRes = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const stockAfterDup = stockAfterDupRes.body.find((p: any) => p.id === 'prod-001').stock;
  assert(
    stockAfterDup === stockAfter1,
    `Stock was NOT decremented a second time on retried sale (Still ${stockAfterDup})`
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 5: Split Payment Validation & Total Verification
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 5: Split Payment & Calculation Validation ---');

  const invalidSplitSale = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/sales',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
    },
    {
      items: [
        {
          productId: 'prod-001',
          name: 'Unga Jogoo Maize Flour 2kg',
          quantity: 1,
          unitPrice: 175,
          costPrice: 145,
          subtotal: 175,
        },
      ],
      subtotal: 175,
      discount: 0,
      tax: 0,
      total: 175,
      payment: {
        method: 'SPLIT',
        cashAmount: 100,
        mpesaAmount: 100, // Sum = 200, exceeding total 175!
        creditAmount: 0,
      },
    }
  );
  assert(
    invalidSplitSale.status === 400,
    'Server rejects mismatched split payments (cash + mpesa > total) with 400 Bad Request',
    `Status: ${invalidSplitSale.status}`
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 6: Unverified M-Pesa References & Duplicate Prevention
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 6: M-Pesa Verification & Duplicate Prevention ---');

  const manualRef = `QAX${Math.floor(100000 + Math.random() * 900000)}`;
  const offlineMpesa1 = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/mpesa/verify-offline',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
    },
    {
      receiptNo: manualRef,
      amount: 500,
      phoneNumber: '0712345678',
    }
  );
  assert(
    offlineMpesa1.status === 200 && offlineMpesa1.body.status === 'PENDING_VERIFICATION',
    'Offline user-entered M-Pesa reference is kept PENDING_VERIFICATION (never falsely marked confirmed)'
  );

  // Attempt to submit identical reference a second time
  const offlineMpesaDup = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/mpesa/verify-offline',
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ownerToken}`,
        'Content-Type': 'application/json',
      },
    },
    {
      receiptNo: manualRef,
      amount: 500,
      phoneNumber: '0712345678',
    }
  );
  assert(
    offlineMpesaDup.status === 400,
    'Duplicate M-Pesa reference is blocked and rejected with 400 Bad Request'
  );

  // -------------------------------------------------------------------------
  // TEST SUITE 7: Rate Limiting on Auth Endpoints
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 7: Auth Rate Limiting ---');

  let rateLimitTriggered = false;
  for (let i = 0; i < 22; i++) {
    const res = await makeRequest(
      {
        hostname: 'localhost',
        port: 3000,
        path: '/api/auth/pin-login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      },
      { pin: '9999', staffId: 'usr-3' }
    );
    if (res.status === 429) {
      rateLimitTriggered = true;
      break;
    }
  }
  assert(
    rateLimitTriggered,
    'Rate limiter triggers 429 Too Many Requests after excessive failed auth attempts'
  );

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(`AUTOMATED TEST RESULTS: ${passedTests} / ${totalTests} PASSED`);
  console.log('================================================================');

  if (passedTests === totalTests) {
    console.log('ALL REQUIRED SECURITY, MULTI-TENANT & TRANSACTION TESTS PASSED!');
    process.exit(0);
  } else {
    console.error('SOME TESTS FAILED!');
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
