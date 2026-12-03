# PrintKK implementation report

Reviewed December 2, 2026 (US Eastern). **Partial implementation; not ready for sales.**

## Account and credentials

- Signed into PrintKK as joe3583@gmail.com; dashboard identifies the Free plan.
- Created `Kintsugi Aurelius Cloudflare` API credential after owner approval and email verification.
- Images, products and designs have full access; orders are read-only. No paid production orders can be submitted using this credential.
- Stored `PRINTKK_API_KEY` and `PRINTKK_SECRET_KEY` as encrypted secrets on Cloudflare Worker `ka-merchandise`. No credential values are included in this repository.
- API authentication is **not verified**. Actual signed Cloudflare-to-PrintKK ping returned HTTP 406; subsequent attempts timed out. Connection must be resolved before catalog synchronization or fulfillment claims.
- Public white-label policy: https://www.printkk.com/help/shipping-fulfillment/1777869927333363713 . Packaging has not been verified with a sample order.

## Website and catalog

- Retained existing page layout, Aurelius Imperial font, original design board and existing product preview crops.
- Removed bookmark and hardcover journal cards from the active page. Preserved six original cards in `archived-bookmark-journal-previews.html`; original artwork files are unchanged.
- Retained notebook, desk mat, mug and shirt cards in each collection; added sweatshirt and hoodie slots for each collection. Total: 18 inactive entries, six per collection. New garment slots explicitly say preview pending; no replacement artwork was generated.
- Proposed prices are $5.99 notebook, $9.99 desk mat, $9.99 mug, $17.99 shirt, $29.99 sweatshirt and $34.99 hoodie, consistently across collections. These are proposals, not activated checkout prices.
- Added the owner's complete Shipping & Fulfillment Notice to the shop. Cart/checkout placement is outstanding because there is no working merchandise or mixed cart checkout.
- Removed old Printify-specific size/options claims from the storefront pending verified PrintKK selections. Actual colours, sizes, size charts, dimensions, materials, finishes and print files remain unresolved.
- No PrintKK designs were created or synced. Storefront slots are not supplier-ready production designs.

## Backend implementation and tests

- Added PrintKK GET client using the official signature rules: ascending ASCII parameter order, Java-style nested serialization, millisecond timestamp, HMAC-SHA256, `api-key` header, and bounded request timeout.
- Added existing-admin-protected `/admin/printkk/verify` and `/admin/printkk/products` routes. No public supplier proxy or order-writing endpoint was added.
- Added PrintKK credential status to `/health` without returning secrets; authentication verified remains false.
- Preserved Printify credentials, read endpoints and legacy mappings. No fulfillment switchover was made.
- Stripe signed merchandise events tagged either Printify or PrintKK are held and deduplicated by event ID; unrelated book events remain ignored by this merchandise service.
- Ten local tests passed: canonical serialization, independently calculated HMAC, credential placement, missing credentials, HTTP/application errors, admin access rejection, valid/tampered/stale Stripe signatures, checkout lock, unrelated book events, duplicate merchandise events and zero supplier calls for held payments.
- Worker deployment succeeded. The temporary diagnostic endpoint was removed from final code.
- These are automated unit/synthetic tests, **not Stripe test-mode payments or successful supplier API tests**.

## Shipping, actual costs and profit

`printkk-cost-review.csv` and `printkk-proposed-catalog.json` enumerate all 18 entries. Actual API order cost, shipping, fees, profit and margin fields remain blank because they have not been verified. Separate observed product-page estimate columns have been added. Reference production costs must not be treated as delivered costs.

PrintKK public catalog lists notebook $2.72, US shirt $8.90, US sweatshirt $17.79–$21.05 and US hoodie $19.90–$20.90. The variant ranges matter. They do not establish API order pricing or shipping eligibility. Signed-in product details subsequently confirmed default product-page prices of $3.70 for desk mat WJM80 and $2.71 for coloured mug WJMAB. They are not API quotes.

Public apparel pages advertise free shipping for the selected US candidates. **API eligibility is not verified and free shipping is not advertised on our shop.** USPS/UPS/FedEx options, first/additional-item charges, mixed-product packing and combined-order rates are unverified. The inspected public API specification contains order creation/payment/shipment endpoints but no separate shipping-quote endpoint; an unpaid order workflow or supplier-confirmed alternative must be established before checkout.

Per-order calculation once actual costs are available:

- Customer total = merchandise + charged shipping + applicable tax.
- Profit = merchandise + charged shipping − manufacturing − supplier shipping − payment processing − tax-service/fulfillment/other expenses. Collected tax is not profit.
- Profit margin = profit / (merchandise + charged shipping), excluding collected tax.

Actual Stripe contracted fees have not been established. No assumed fee schedule or profit estimates have been presented as verified results. No higher prices were implemented.

## Stripe, tax and Lulu preservation

- Connected Stripe account remains Vision to Motion. Connector currently exposes live mode only; no test account was available, so no real Stripe test-mode Checkout session was completed.
- No Stripe products, prices, payment links, tax settings, book service, audiobook service, digital access code or Lulu configuration were changed.
- Maryland tax approval and Stripe registration readiness have not been established during this session. Live merchandise checkout remains blocked.
- Existing Lulu integration was preserved by leaving its code/configuration untouched. An actual Lulu sandbox order, mixed book/merchandise checkout, notifications and shipment tracking were **not tested**.
- No samples, subscriptions, inventory, paid production orders or paid API calculations were purchased.

## Remaining launch blockers

1. Resolve PrintKK API HTTP 406/timeouts and obtain successful signed product reads.
2. Select exact products/variants, verify print requirements and recover standalone production artwork. The composite design board is not automatically a production master.
3. Create and verify all 18 PrintKK designs and variant mappings; obtain accurate shipping quotes and API free-shipping confirmation.
4. Verify actual costs and Stripe fees, calculate delivered totals/profit/margins, and request approval only if proposed retail prices must increase.
5. Connect Stripe test mode, establish Maryland readiness, implement on-site payment entry and a mixed cart, then test provider-specific shipping, payment-to-order dispatch, idempotent retries and notifications.
6. Order-writing permissions and funding/payment authorization remain separate from this read-only-order credential. Do not spend or enable production without the owner's authorization.
7. Run actual desktop/mobile cart and checkout tests, Lulu sandbox regression tests and tracking tests before launch.

## Primary references

- https://api-docs.printkk.com/business
- https://api-docs.printkk.com/custom/signature.html
- https://api-docs.printkk.com/custom/authentication.html
- https://www.printkk.com/print-on-demand/spiral-notebooks
- https://www.printkk.com/print-on-demand/apparels
- https://www.printkk.com/help/shipping-fulfillment/1821347686071087594


## Final product-page observations and deployment verification

The live storefront was checked after deployment: 18 proposed-price labels, three hoodie headings, and the complete Shipping & Fulfillment Notice were visible. All purchase controls remain disabled. Desktop DOM verification passed; a separate mobile viewport test was not performed.

Signed-in PrintKK product pages were inspected with United States selected. These are displayed starting rates for the default variant, not verified checkout/API quotes.

| Candidate | Code | Default manufacturing | First shipping from | Additional item | Manufacturing + first shipping | Proposed retail | Customer total if starting shipping is passed through, before tax |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Spiral notebook | MGXHAJ | $2.72 | $6.47 | $2.87 | $9.19 | $5.99 | $12.46 |
| Extra large desk mat | WJM80 | $3.70 | $12.28 | $7.27 | $15.98 | $9.99 | $22.27 |
| Coloured ceramic mug, 11 oz | WJMAB | $2.71 | $8.89 | $3.61 | $11.60 | $9.99 | $18.88 |
| US Gildan 5000 shirt | CJVMJK | $9.90 | $0 displayed | $0 displayed | $9.90 | $17.99 | $17.99 |
| US crewneck sweatshirt | 6883H8 | $17.79 displayed | Unverified | Unverified | Unverified | $29.99 | Unverified |
| US fleece hoodie | NHQCGP | $19.90 | $0 displayed | $0 displayed | $19.90 | $34.99 | $34.99 |

The shirt's current candidate base price is $1 above the earlier $8.90 reference. The crewneck displayed **Sold out** and was absent from the inspected dashboard search results; it must not be activated on the basis of its historical price. No alternative was substituted. Shipping affordability is a material issue for notebook, mat and mug; additional-item rates are product-specific and do not prove mixed products can share a parcel.

Product details and source URLs are in `printkk-product-observations.json`. Notebook: 165 pages, paper/cardboard, sublimation, identical artwork on front/back. Mat: 35.4 × 15.7 inches, polyester/rubber, 3 mm base, single-side sublimation. Mug: ceramic 11 oz, nine colour swatches shown, hand washing indicated. Shirt: Gildan 5000 cotton, front DTF, S–3XL, two colour swatches. Hoodie: 50/50 cotton/polyester, 270 gsm, front/back DTF, S–XXL, three colour swatches. Colour names and supplier variant IDs are not verified; these are candidates, not finalized SKU mappings.

Both inspected shirt and hoodie size guides were read. Size charts have not been added to the customer shop because no supplier variant mapping is finalized. PrintKK's notebook print guide specifies JPG/PNG, RGB, at least 150 dpi after placement. Original artwork still needs placement-specific resolution checks.

The final deployed Worker source was independently downloaded and checked: PrintKK client and credential-status fields present; temporary diagnostic route absent. Its health response confirms both PrintKK credentials configured, authentication unverified, sales disabled and production disabled. No claim of successful PrintKK API connectivity is made.


## Stripe sandbox implementation checkpoint
- Connected Vision to Motion sandbox acct_1TsoLsGjlZXUEKeH. Authorized head-office address saved; Tax Settings active. No tax registration recorded.
- Actual sandbox Tax Calculation taxcalc_1UiS5OGjlZXUEKeHR8CFAqlW returned Maryland taxability_reason not_collecting. Tax collection is not verified.
- Actual embedded_page Checkout Session cs_test_a02H0Xfc2cyvDZtQ1CWXMdjna273MY1dKQwU9IwQ7cVvZuOavi2yn437cs created through Stripe connector; unpaid. No browser payment completed.
- Deployed protected POST /admin/sandbox/checkout to ka-merchandise. Server fixes test notebook price at $5.99, enables automatic tax, rejects live API keys and unexpected live responses. Admin bearer required. No supplier writes exist.
- STRIPE_SANDBOX_KEY is absent from Cloudflare; runtime checkout cannot create sessions until a restricted sandbox key is securely configured. Publishable sandbox key and isolated sandbox webhook secret also required for browser payment and event delivery tests.
- Removed temporary connection-diagnostic route by replacing deployed source with permanent modules. Existing bindings inherited.
- 13 local tests passed. These do not constitute a completed browser checkout, mixed cart, Lulu or PrintKK fulfillment test. Live sales remain disabled.


## Cloudflare sandbox authentication verified
- STRIPE_SANDBOX_KEY confirmed encrypted and authenticated successfully from deployed Worker. Actual session cs_test_a0hBwCLHZmLhW4XCPhceVQUCCd9ErUmMcSRgYTHRelHrA5ymddv5bjE0y0 created; livemode=false; no payment or fulfillment. Temporary verification route removed.
- Separate sandbox Stripe webhook we_1UiSa2GjlZXUEKeHdD9obvky created for completed, asynchronous success and failure events at /webhooks/stripe-sandbox. Signing secret stored encrypted as STRIPE_SANDBOX_WEBHOOK_SECRET. Sandbox receiver rejects live events. Actual Stripe delivery is not yet tested.
- Earlier missing-key checkpoint is superseded: sandbox server key and webhook signing secret now configured. Publishable key remains absent. Browser embedded form, completed payment and real event delivery remain untested.
- Live source and all existing bindings preserved; no live sales or supplier production enabled.


## Completed embedded sandbox payment — December 3, 2026
- Configured owner-provided sandbox publishable key as STRIPE_SANDBOX_PUBLISHABLE_KEY. No live key used.
- Deployed a private capability-protected sandbox page using Stripe.js endive createEmbeddedCheckoutPage. No public storefront purchase button was enabled. Full shipping notice is present.
- Browser completed the $5.99 test notebook payment using Stripe test Visa 4242 and fictitious customer details. Stripe API independently confirms session cs_test_a0FlvKtL5YauzxHuH2rQTdllbA75RYBnkqxxK5Fu9ez7ljsT2TFWSnttV7: status complete, payment_status paid, livemode false, amount_total 599.
- Actual Stripe webhook event evt_1UiSfoGjlZXUEKeHgw9OOraV reached Cloudflare. D1 holds the matching session with livemode=0 and status held_sales_not_approved. No supplier production was submitted.
- Test remained embedded on the private Worker review page. It is not yet mounted on the public KintsugiAurelius.com storefront. No mixed cart or live payment was tested.
- Tax total was $0.00. Earlier Maryland calculation returned not_collecting; Tax Settings active does not establish tax registration or verified tax collection.
- All 14 automated tests pass. Private review access is controlled by SANDBOX_REVIEW_TOKEN; token value is not committed.
- PrintKK connectivity, supplier artwork/variant mapping, actual shipping calculations, mixed carts, Lulu test fulfillment and tax registration remain launch blockers.
