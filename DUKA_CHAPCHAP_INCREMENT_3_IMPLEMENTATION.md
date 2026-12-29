# Duka Chapchap Increment 3 — revised scope

Builds on the supplied Increment 2 route-compatible packages. This is an additive update.

## Included in this revision
- Product-front image recognition using Gemini, with optional barcode data as a supporting signal only. The response includes brand, name, variant, size, category, confidence, uncertainty flags and suggested inner/outer packaging.
- Inventory recognition flow: photograph the product, review/edit the suggestion, enter cartons, packets per carton and loose packets, and see the calculated base-unit total. Nothing is saved until the normal product form is submitted.
- POS recognition flow: identify a product from a photo, confirm the match, and add it only if it already exists in the business catalogue. It does not create a new item or change stock from an AI guess.
- A persistent green floating microphone on the inventory page. Speech fills a draft only; user reviews and submits. Requires browser speech recognition support and microphone permission.
- Game-style guided onboarding with steps for setup, catalogue, stock taking, POS and business reports.
- Device & permission centre: contextual camera/microphone requests, user-selected contact picker where supported, system share sheet, Bluetooth/USB device selection where supported, and print-dialog test.
- Payment destinations for Pochi la Biashara and bank/Pesalink remain securely stored and clearly labelled manual reconciliation until approved provider API access exists. Existing M-Pesa STK/C2B transaction functionality is preserved.

## Explicitly excluded
- No C2B SMS/push/message notification feature is introduced in this increment. Existing M-Pesa C2B transaction processing and reconciliation code from Increment 2 is not removed.

## Browser/platform limitations
- A web/PWA app cannot request blanket access to private SMS or contacts. It can launch a user-controlled share sheet or Contact Picker where supported. No background message reading is implemented.
- Camera and microphone permissions are requested only when the user invokes the feature. “Visual” access is covered by camera permission; there is no separate visual permission.
- Bluetooth and USB support depends on browser, OS, device and protocol. Keyboard-emulating barcode scanners generally type into focused inputs. Receipt printers can use system print dialog; direct thermal printing needs a compatible browser bridge/vendor SDK or native wrapper.
- This increment includes device discovery/selection and print fallback, not a universal certified driver for every scanner/printer model.

## Additional recommendations carried forward
- Central AI service; confidence-based verification; industry-specific product intelligence; configurable packaging units; unmatched transaction/reconciliation centre; smart transaction matching; device management; audit trail; offline queue and retry; confirmation before automated changes.
- Preserve Increment 2 auth, RBAC, business-data separation, subscription/trial, POS, inventory, finance, offline support, WhatsApp marketing, AI assistance, mobile navigation and branding.

## Environment and migration
- Preserve existing Increment 2 environment variables and migrations. Keep `GEMINI_API_KEY` in backend secret storage to enable product recognition.
- Apply `migrations/20261226_increment_3_payment_connections.sql` once if not already applied. No C2B notification schema or callback is added.
- Keep provider secrets server-side. Do not put payment credentials in frontend code.

## Test checklist
- Confirm backend migration and existing auth/tenant/RBAC tests.
- Verify product recognition with a clear front image, low confidence and unreadable label.
- Verify cartons × packets-per-carton + loose packets; reject zero/negative or unconfirmed packaging values in production validation.
- Verify stock and POS AI suggestions never mutate records before user confirmation.
- Test microphone denied/unsupported/allowed states.
- Test Contact Picker/share sheet and gracefully handle unsupported browsers.
- Test scanner keyboard input, USB/Bluetooth discovery where available, and print dialog on target devices.
- Test offline queue/retry and ensure C2B message notifications are absent.


## PWA automatic update system (added)
- The frontend PWA service worker uses prompt-based updates rather than silently reloading the app.
- New builds are detected and downloaded in the background; users receive an in-app “Update now” / “Later” prompt.
- The app checks for updates on registration, when the browser window regains focus, when the document becomes visible, when connectivity returns, and hourly while open.
- Applying an update is user initiated so a cashier can finish a sale or stock entry first. The browser reloads after the new service worker activates.
- `/updates/` is a public information page; it does not host or install binaries. The permanent install URL remains the production app origin.
- `/version.json` exposes the frontend release metadata. Update the version value and release notes for each production release.
- Hosting must serve `sw.js` without long-lived caching and must deploy the new `dist/` contents to the same origin and path. Keep the PWA manifest and service-worker scope stable.
- Existing installations update through the service worker. Users do not need to reinstall for normal PWA releases. Browser/OS policies may delay checks until the app is opened and online.

### Release 1.0.1 — PWA update delivery
- Added a user-confirmed PWA update prompt and background update checks.
- Public update information page: `/updates/`. Permanent app/install URL remains the production origin (`/`).
- No separate APK is generated by this update. For the current installable web app, service-worker updates are the delivery mechanism.
