# Paid onboarding deployment

The frontend remains independently deployable on port 8080; Express uses API_PORT (default 4000).

1. Apply the existing schema and M-Pesa migrations first, then run:
   `psql -h <host> -U <user> -d <database> -f migrations/20261107_paid_onboarding.sql`
2. In the backend environment set BREVO_API_KEY to your own Brevo API key. Verify info@dukachap.co.ke as a sender in Brevo. BREVO_SENDER_EMAIL defaults to that address; PLATFORM_OWNER_EMAIL defaults to jasonelshaddai@gmail.com. Never put this key in frontend variables.
3. Configure the platform Daraja credentials, PUBLIC_BASE_URL and CORS_ORIGINS. Set a strong JWT_SECRET and NODE_ENV=production.
4. Production callback requests are denied unless MPESA_ALLOWED_IPS contains the approved callback ingress IPs. Socket peer addresses are checked, not user-supplied X-Forwarded-For. If a reverse proxy sits in front of Express, restrict Safaricom traffic at that proxy and allow only its private peer address here. Do not allow a proxy that accepts arbitrary public callers on callback paths.
5. Run `bun run dev` in backend and frontend independently. Set VITE_API_URL to the public backend address when hosting the frontend separately. Your static host must serve index.html for frontend page URLs.

## Access and payment rules
- `/` is public landing; `/pricing`, `/checkout`, `/register`, and `/login` are public.
- `/dashboard`, `/pos`, `/inventory`, and all other shop pages require a verified account with an unexpired subscription. No automatic demo login.
- Expired users receive a billing-only session; account validation and an exact set of renewal endpoints remain accessible. Every shop API call is independently subscription-checked. Platform administrator accounts remain able to manage shops.
- One prepaid monthly package is reserved to a 24-hour checkout token. The backend stores only its hash. Payment reservation and account creation are atomic and cannot reuse a receipt.
- C2B ownership requires the paybill reference or unmasked payer phone to match the checkout. Masked till payments require owner assistance; receipt knowledge alone is not enough.
- Account creation sends a welcome email, a separate formatted paid-invoice email and an owner notice through Brevo. Passwords are never emailed. Delivery failures do not undo a paid account and are logged on the backend.
- A checkout token is kept only in the current tab's memory. Reloading loses the checkout token; finish in the same tab. Reserved payments with a lost token require platform-owner assistance.

## Verification still required on your hosted services
The development sandbox has no running PostgreSQL/Express backend, Daraja credentials or Brevo API key. Live STK/C2B confirmation, atomic signup, renewal and actual email delivery must be verified against your hosted backend after applying the migration.

## Default shop-owner account
After applying the schema and configuring `backend/.env`, run from `backend/`:

```bash
bun run db:seed-owner
```

This explicitly creates `admin@dukachap.co.ke` as a shop OWNER (not a platform administrator) with one month of Pro access. Use the password requested in chat. Only its bcrypt hash is stored. No payment receipt is fabricated and normal signup remains paid-only. Existing accounts are never overwritten or renewed by this command; repeated runs leave them unchanged. Change this publicly known default password before exposing the account publicly. Phone/location are left empty rather than invented.