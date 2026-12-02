# Printify integration status — December 2, 2026

## Completed
- Free Printify account accessed and onboarding completed.
- Store 29999878 named Kintsugi Aurelius and connected as custom_integration.
- Order submission set to Manual; automatic provider upgrade disabled.
- Restricted token saved as encrypted PRINTIFY_API_TOKEN in ka-merchandise.
- Token excludes orders.write and shops.manage.
- Deployed Cloudflare Worker and authenticated GET shops/products test passed.
- Published https://kintsugiaurelius.com/merchandise.html with three collections and 18 draft catalog entries.
- Checkout always returns HTTP 403; no production submission endpoint exists.
- Created isolated ka_merch_payment_holds table in the existing database.
- Existing homepage, digital-store Worker, Stripe webhook and Lulu configuration left unchanged.
- Seven automated safety tests passed. Live GET health/catalog passed; live checkout rejection passed.

## Supplier decision
Printify has first preference for merchandise. Authenticated catalog contains bookmark, hardcover journal, spiral notebook, desk mat, black shirt and black mug candidates. Blueprint candidates: 765, 485, 74, 488, 12 (Bella+Canvas 3001), 479 respectively. These are candidates, not approved variants.

The aluminum page-slot bookmark is not an approved replacement for a premium gold-tassel bookmark. Hold that product until the requested finish is sourced or a substitution is approved.

Printful remains a merchandise alternative; its custom API also supports storefront integrations. Lulu remains the book supplier. See the existing SUPPLIER_REVIEW.md and supplier-comparison.csv for the detailed product comparison, provisional pricing, material differences and source links. No subscriptions or samples purchased.

## Incomplete
- Stripe connector read access works for Vision to Motion, but webhook creation repeatedly returns an authentication-request response. No merchandise webhook was registered.
- Browser fallback reached Stripe passkey/security-key/biometric verification and timed out. Continue from the preserved Stripe tab.
- STRIPE_WEBHOOK_SECRET is not yet configured. Deployed webhook rejects unsigned requests.
- Only a live Stripe account is exposed by the connector. No Stripe sandbox checkout or real payment test was performed.
- No Printify products have been created: 18 draft design slots are present in the website catalog, not production-ready supplier listings.
- Preserve existing approved crest/statue art. Fracture-only flat artwork remains missing according to the recovered private-shop review. No replacement art was created.
- Final artwork, print providers, variant IDs, template dimensions, shipping quotes and approved prices remain pending.
- Full payment-to-Printify fulfillment is NOT complete. This release deliberately cannot submit an order or accept merchandise payment.

## Validation
Run: node --test merchandise/integration.test.mjs

Tests cover: 18 unique inactive designs; checkout rejection even with forged approval flags; admin access rejection; valid/tampered/stale Stripe signatures; unsigned payment rejection; unrelated book-event isolation; held merchandise events with idempotent inserts and zero supplier calls.

## Sources
- https://developers.printify.com/
- https://developers.printful.com/docs/
- https://www.lulu.com/sell/sell-on-your-site/print-api
- https://developers.cloudflare.com/workers/configuration/secrets/

No live merchandise sales, production orders, paid subscriptions, tax calculations or sample purchases were activated.
