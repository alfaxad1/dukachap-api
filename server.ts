// Standalone Duka Chap API server. Runs independently of the frontend.
import 'dotenv/config';
import express from 'express';
import { apiRouter } from './src/server/api.ts';
import { ensureDatabaseSeeded } from './src/server/seed-db.ts';

const app = express();
const PORT = Number(process.env.API_PORT || process.env.PORT) || 4000;
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:8080,http://localhost:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// CORS so the frontend (on another port/domain) can call the API.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Checkout-Token');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: '8mb' }));
app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/api', apiRouter);

app.listen(PORT, '0.0.0.0', async () => {
  console.log(`Duka Chap API running on http://localhost:${PORT}`);
  try {
    await ensureDatabaseSeeded();
  } catch (err) {
    console.error('Error during startup database seed:', err);
  }
});
