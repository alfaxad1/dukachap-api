import http from 'http';

function makeRequest(
  options: http.RequestOptions,
  postData?: any
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let parsed = data;
        try {
          parsed = JSON.parse(data);
        } catch {}
        resolve({ status: res.statusCode || 0, body: parsed });
      });
    });

    req.on('error', reject);

    if (postData) {
      req.write(typeof postData === 'string' ? postData : JSON.stringify(postData));
    }
    req.end();
  });
}

async function testConcurrency() {
  console.log('--- TEST: Concurrent Sales Stock Deduction ---');

  // Authenticate as owner
  let login = await makeRequest(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/api/auth/pin-login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
    { pin: '1234', staffId: 'usr-1' }
  );

  // If rate limited by previous test, generate demo token
  if (login.status !== 200) {
    login = await makeRequest({
      hostname: 'localhost',
      port: 3000,
      path: '/api/auth/demo-token',
      method: 'GET',
    });
  }

  const token = login.body.token;

  // Read initial stock of Pembe (prod-002)
  const prodsRes = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const pembe = prodsRes.body.find((p: any) => p.id === 'prod-002');
  const initialStock = pembe.stock;
  console.log(`Initial stock for Pembe: ${initialStock}`);

  // Run 4 concurrent checkout requests, each buying 1 packet with unique idempotency keys
  const promises = [];
  for (let i = 0; i < 4; i++) {
    const idempKey = `concurrent-test-${Date.now()}-${i}`;
    promises.push(
      makeRequest(
        {
          hostname: 'localhost',
          port: 3000,
          path: '/api/sales',
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        },
        {
          idempotencyKey: idempKey,
          items: [
            {
              productId: 'prod-002',
              name: 'Pembe Maize Meal 2kg',
              quantity: 1,
              unitPrice: 170,
              costPrice: 140,
              subtotal: 170,
            },
          ],
          subtotal: 170,
          discount: 0,
          tax: 0,
          total: 170,
          payment: {
            method: 'CASH',
            cashAmount: 170,
            mpesaAmount: 0,
            creditAmount: 0,
          },
        }
      )
    );
  }

  const results = await Promise.all(promises);
  const successCount = results.filter((r) => r.status === 201).length;
  console.log(`Concurrent requests completed: ${successCount} / 4 succeeded with 201 Created`);

  // Verify stock in database
  const finalProdsRes = await makeRequest({
    hostname: 'localhost',
    port: 3000,
    path: '/api/products',
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const finalPembe = finalProdsRes.body.find((p: any) => p.id === 'prod-002');
  console.log(`Final stock for Pembe: ${finalPembe.stock}`);

  if (finalPembe.stock === initialStock - successCount) {
    console.log('CONCURRENCY TEST PASSED: Stock exactly matches initial - sold count with zero race condition corruption!');
    process.exit(0);
  } else {
    console.error(`CONCURRENCY TEST FAILED: Expected ${initialStock - successCount}, got ${finalPembe.stock}`);
    process.exit(1);
  }
}

testConcurrency().catch((err) => {
  console.error(err);
  process.exit(1);
});
