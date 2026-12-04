# Digital checkout and Maryland tax — December 4, 2026

Owner sales authorization is already received. Live purchasing remains unavailable because live Stripe has no active tax registrations, its tax head office has now been saved with owner approval, but ebook/audiobook/clothing descriptions have been confirmed, and digital checkout links are not yet created. Do not mark these as completed by setting flags alone.

## Implemented

- Added server requirements for a verified Maryland Stripe registration and tax-exclusive, automatic-tax checkout links before exposing purchase URLs.
- Paid webhook data must include completed automatic tax and exact subtotal/tax/total reconciliation before purchaser access is granted.
- Existing private-file delivery, access cookies, refund/dispute revocation, rate limiting and streaming are retained.
- The House and When I Was Light edition controls now query the actual store catalog and turn into purchase links when that product is available; offline or unavailable products stay disabled.
- Dedicated live Stripe webhook we_1UizdyGeZJn3vOOJfAP8SrtO connects completed/asynchronous payments, refunds and disputes to ka-digital-store. Signing secret is stored encrypted in Cloudflare. Existing Vision to Motion and merchandise endpoints are unchanged.
- All 67 expected ebook/audio/track objects exist and are nonempty in private R2. This is an existence check, not a fresh full-book audio review.

## Verification

Five digital integration tests pass (83 total digital/merchandise/color regression tests pass), using real in-memory SQLite for the payment/access flow: signed paid taxed purchase unlocks the ebook; duplicate events create one order; ebook purchase cannot unlock audio; refund revokes access; tampered, unpaid, incorrect-price, wrong-mode, unrelated and incomplete-tax events cannot create access. Other tests validate checkout readiness and storefront URL authority.

Stripe sandbox-only registration taxreg_1UizbhGjlZXUEKeHvW6mkewV simulates Maryland collection. It is not a real state registration and does not modify live registration status. Test calculation taxcalc_1UizbrGjlZXUEKeHgArN27LG returned livemode=false, standard_rated, 6.0 percent: $4.99 ebook + $0.30 tax; $12.99 audiobook + $0.78 tax; $17.99 shirt + $1.08 tax. No live tax calculation or payment was submitted.

## Remaining

- Maryland registration is still pending by owner confirmation; no approval was found in the focused connected-mail search. Add a live Stripe registration only after actual approval is confirmed.
- The owner explicitly approved saving the existing Bowie business address to live Stripe Tax after the initial auto-review rejection. It was saved successfully; Stripe Tax Settings now reports active. This settings status does not mean Maryland registration is active.
- Owner-confirmed product descriptions mapped to canonical Stripe categories: permanent ebook download txcd_10302000; audiobook txcd_10301000; ordinary clothing txcd_30011000. The statue service requires a separate delivery/classification decision. Canonical source: https://docs.stripe.com/tax/tax-codes.
- Create prices with tax_behavior=exclusive; Checkout links with automatic_tax enabled, quantity fixed at one, metadata sku, and post-payment redirect to the existing private access page with CHECKOUT_SESSION_ID. Keep links inactive until fulfillment and live tax are verified.
- Populate PAYMENT_LINKS with exact Stripe IDs/URLs, automaticTax=true and taxBehavior=exclusive only after retrieval verifies those settings. Set TAX_MD_REGISTRATION_ID to the actual active live registration and TAX_SETUP_VERIFIED=true only after the live tax preview passes. Do not use the sandbox registration ID in live settings.
- Verify one live invoice preview without charging or finalizing, check taxability_reason, and complete a separate real sandbox purchase/access test before opening sales.
- Merchandise production mappings/shipping/fulfillment and the statue service customer flow remain incomplete. This change does not activate them or change Lulu checkout.

No real orders, samples or charges were submitted by this change.

Four live Stripe catalog products/prices were created without purchase links: The House ebook $4.99 and audiobook $12.99; When I Was Light ebook $4.99 and audiobook $9.99. Prices use tax_behavior=exclusive. Bundles still need separately verified line allocation and checkout setup.
