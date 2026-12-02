# Printify integration status — December 2, 2026

## Connected and verified
- Free Printify account accessed; Kintsugi Aurelius API store 29999878 connected as custom_integration.
- Restricted PRINTIFY_API_TOKEN encrypted in Cloudflare Worker ka-merchandise. No orders.write or shops.manage permission.
- Printify order submission set to Manual; automatic provider upgrade disabled.
- Authenticated Cloudflare-to-Printify shops/products requests passed.
- Website page: https://kintsugiaurelius.com/merchandise.html — three collections, eighteen inactive catalog entries.
- Separate Stripe webhook registered on Vision to Motion: we_1UiN1XGeZJn3vOOJtvfSGw0e.
- Stripe destination: https://ka-merchandise.joe3583.workers.dev/webhooks/stripe.
- Subscribed events: checkout.session.completed and checkout.session.async_payment_succeeded.
- STRIPE_WEBHOOK_SECRET stored as encrypted Cloudflare secret.
- Existing book/digital Worker, Lulu settings and original Vision to Motion webhook left unchanged.

## Test evidence
Seven local automated tests passed (node --test merchandise/integration.test.mjs).

Signed synthetic HTTP events against the deployed Worker passed:
- Valid signature: HTTP 200; merchandise payment held; productionSubmitted false.
- Duplicate delivery: HTTP 200; exactly one D1 hold record.
- Invalid signature: HTTP 400.
- Expired signature: HTTP 400.
- Unrelated book event: HTTP 200, ignored.
- Merchandise checkout: HTTP 403, MERCHANDISE_SALES_NOT_APPROVED.

One fixture hold record, evt_ka_integration_fixture_20261202, is marked livemode=0. This is a synthetic test fixture, not a Stripe-generated payment. No card was charged, no Stripe Checkout payment was performed, and no Printify order was created.

## Supplier decision
Printify has first preference for merchandise. Authenticated catalog contains candidates for all six product types. Candidate blueprint IDs: bookmark 765; hardcover journal 485; spiral notebook 74; desk mat 488; Bella+Canvas 3001 shirt 12; black mug 479.

The aluminum page-slot bookmark is not an approved substitution for the requested premium gold-tassel product. Keep bookmarks pending sourcing or explicit substitution approval.

Printful remains the merchandise alternative; Lulu remains the book supplier. See the separate supplier comparison for material/price tradeoffs. No subscriptions or samples purchased.

## Remaining before launch
- Map final approved artwork, provider/variant IDs and print templates for the 18 designs. Draft catalog slots are not production-ready Printify listings.
- Source premium gold-tassel bookmarks.
- Obtain shipping quotes; approve prices and customer policies.
- Connect a Stripe sandbox for a real sandbox checkout test; only live account context is currently exposed by the connector.
- Complete and test the future payment-to-order dispatcher after explicit authorization for production access.
- Obtain separate approval to enable merchandise sales and production.

This release is intentionally an authenticated connection and hold-only payment receiver. Checkout is hard-blocked, supplier order submission is absent, and full automated paid fulfillment is not activated.

## Sources
- https://developers.printify.com/
- https://developers.printful.com/docs/
- https://www.lulu.com/sell/sell-on-your-site/print-api
- https://developers.cloudflare.com/workers/configuration/secrets/
