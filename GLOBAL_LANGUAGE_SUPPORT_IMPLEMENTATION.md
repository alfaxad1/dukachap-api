# Duka Chapchap — Global Language Support (Frontend + Backend)

## Included in this update

### Frontend
- Added a global `LanguageProvider` and `useLanguage()` hook.
- Added a language selector in the global header and Settings.
- Added persistent device preference and account preference restore after sign-in.
- Added locale metadata for a broad set of languages and regional variants.
- Added starter UI translations for English, Kiswahili, French, Spanish and Arabic.
- Added RTL document direction handling for Arabic, Urdu, Persian and Hebrew.
- Added translation API client method for translating dynamic/user-generated content.
- Added initial translated navigation labels and descriptions.

### Backend
- Added `users.preferred_language` with an English default.
- Added authenticated GET/PUT `/api/me/language` endpoints, scoped to the signed-in user.
- Added authenticated POST `/api/me/translate` endpoint for bounded batches of up to 30 strings.
- Translation uses the existing Gemini integration (`GEMINI_API_KEY`) and an in-memory response cache.
- Translation endpoint validates locale codes and payload size, preserves batch order, and returns explicit errors when translation is not configured.

## Required deployment
1. Apply `dukachap-api-main/migrations/20261227_multilingual_user_preferences.sql` to the production PostgreSQL database.
2. Ensure the backend deployment has `GEMINI_API_KEY` configured to enable on-demand translations.
3. Deploy backend before frontend so the language preference endpoints exist when the new UI is used.
4. Deploy the frontend update.

## Important scope note
This is a global-ready multilingual foundation, not a claim that every existing hard-coded string in every screen has already been translated. Starter dictionaries cover key shared navigation and common controls in five languages. Additional screen strings must be moved into translation keys and reviewed by native/professional translators. The locale catalogue is extensible; it does not imply perfect machine-translation coverage for every language. Product names, customer-entered records, legal/tax text, payment references and financial values must not be silently rewritten.

## Behaviour and safeguards
- Each employee has an independent language preference.
- Language preference is separate from business locale, currency and tax settings.
- Changing language never changes stored records, currency values, stock quantities, transaction IDs or payment details.
- If the backend is offline or the user is signed out, the selected language remains saved on the device.
- The live translation endpoint requires an authenticated session and a configured Gemini API key.
