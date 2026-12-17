# Duka Chapchap 2.0 — backend update notes

This update is an additive foundation against the supplied December 7 source archive.

## Included
- `src/shared/industry-catalog.ts`: one structured industry catalogue for retail, supermarkets, hospitality, pharmacy, restaurants, wholesale, manufacturing, salons, agriculture, fashion, professional services, construction and logistics. It carries the illustrative KES/month prices supplied in the specification, package modules, audiences and scale-based recommendation.
- `GET /api/onboarding/v2/catalog`: returns the catalogue, a 21-day trial length and an explicit no-payment-at-signup flag.
- `POST /api/onboarding/v2/trials`: validates industry/type/size, creates the tenant and OWNER account transactionally, and starts a 21-day trial without creating a payment intent or requesting M-Pesa.
- `migrations/20261216_duka_2_industry_trial.sql`: additive business industry, size, configuration and trial columns/indexes.
- Trial-aware subscription access check and business profile exposure for the new fields.
- Existing paid signup, Daraja/M-Pesa integration, PostgreSQL schema and legacy retail plans are retained.

## Apply
1. Back up PostgreSQL.
2. Apply `migrations/20261216_duka_2_industry_trial.sql` to the target database.
3. Install dependencies using the existing lockfile and run `npm run lint` and `npm test`.
4. Deploy backend and frontend together; configure the same API URL as the existing deployment.

## Important remaining production work
This ZIP is a first implementation increment, not a claim that every item in the product specification is complete. The new catalogue is the source for signup display and recommendation; the legacy payment/renewal flow still uses the original three retail plan prices. Before charging customers for non-retail industries, implement and test catalogue-backed subscription checkout, payment amount verification, plan entitlement enforcement and plan changes. Add expiry/grace/read-only handling, admin-editable catalogue persistence, audit events and migration rollback procedures. Enterprise quotes are currently display-only. Pharmacy prescription/compliance workflows, hotel PMS, manufacturing production, restaurant kitchen workflows, supplier marketplace, WhatsApp, voice capture, forecasting and offline conflict resolution are not implemented by this increment.

Prices in the catalogue are the supplied proposed values, not validated market tariffs. The endpoint exposes `pricesAreIllustrative: true` so they should not be treated as final until approved.
