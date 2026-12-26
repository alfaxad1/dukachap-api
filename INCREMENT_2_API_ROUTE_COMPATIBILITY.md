# Duka Chapchap Increment 2 backend – API route compatibility

The Express server mounts `apiRouter` at `/api` (`server.ts`), and `apiRouter` mounts `onboardingRouter`. The onboarding router exposes these paths:

- `GET /api/v2/catalog`
- `POST /api/v2/recommendations`
- `POST /api/v2/trials`

The frontend calls these exact paths. Do not add `/onboarding` between `/api` and `/v2`.

## Frontend environment
`VITE_API_URL` may be either the backend origin (`https://api.example.com`) or the API base (`https://api.example.com/api`). The fixed frontend normalizes both forms and avoids duplicate `/api/api` paths. Leave it empty when the frontend and backend are served from the same origin with `/api` routing.

## Deployment checks
1. Deploy this backend package.
2. Confirm `GET https://YOUR-BACKEND/api/health` returns HTTP 200.
3. Confirm `GET https://YOUR-BACKEND/api/v2/catalog` returns JSON with an `industries` array.
4. Confirm CORS permits the frontend origin if frontend and backend use different domains.
5. Deploy the matching fixed frontend package.
6. Test recommendations and trial registration in staging before production.

The route correction does not change authentication, tenant isolation, trial logic, database schema or M-Pesa credentials.
