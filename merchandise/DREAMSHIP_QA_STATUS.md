# Dreamship — isolated integration preparation, January 2, 2027

Not deployed. This is a test-only adapter, not an enabled fulfillment provider.
Existing PrintKK mappings, Stripe settings, artwork, storefront, prices, tax,
shipping charges, and digital commerce are unchanged. No money spent. The price-only change is separately published on main.

## Observed in authenticated Kintsugi Aurelius Dreamship account

- Basic plan; account balance $0.00, no payment methods, Automatic Billing Off.
  Billing screen says orders are rejected once the effective balance is zero.
- API settings: no API keys or webhook URLs yet; a credential must be
  created and stored as a Cloudflare secret, not in the repository.
- Credit-card deposit fee shown in dashboard is 2.9% + $0.30; PayPal 5% + $0.49,
  ACH 0.8% up to $5 and Payoneer/PingPong no fee. Confirm the exact automatic
  payment fee before activation; do not add funds or a payment method in QA.

### Verified candidate catalog

| Product | Item / variant | Basic production | US economy first / additional |
|---|---|---:|---:|
| Accent Edge-to-Edge Mug, black accent, 11oz, dye sublimation | 718 / 10969 | $5.79 | $5.19 / $3.19 |
| Sleeve Printed Unisex Standard Hoodie, black, DTG, S–XL | 823 / size-specific | $20.99 | $7.49 / $4.19 |
| Same hoodie, black 2XL–5XL | 823 / size-specific | $23.39 / $24.59 / $25.79 / $26.99 | $7.49 / $4.19 |

The shipping table also lists a $0.50 *holiday shipping surcharge* for these
variants; confirm applicability with a destination estimate before activation.
The first print area is included in product cost. The hoodie front/back each
have $3.99 additional-area fees; left/right sleeves each have $4 additional
fees. The mug template is 2742 × 1155 px, 300dpi, key 11oz. Hoodie print keys
are front (3000 × 3000), back (4050 × 4650), and left_sleeve/right_sleeve
(1200 × 4800), all 300dpi. Product 823 is explicitly DTG, Gildan 18500 or
equivalent, solid colors 50% U.S. cotton / 50% polyester. It is not all-over
sublimation. The regular alternative marked DTG/DTFx is excluded.
Account catalog showed multiple hoodie colors, including Black, White, Navy
Blue, Red, Forest Green, Gold, Purple, pink and grays; do not expose colors
or sizes without mapping exact IDs, availability and approved design files.
Mug black accent is the required variant; do not substitute a different mug.

**Owner approved new mug retail $12.99 on January 2, 2027.** Published
storefront HTML and all three D1 mug mappings have been updated; regular
hoodies stay $37.99. The public cart was verified at $12.99 merchandise,
$11.81 existing PrintKK shipping, $24.80 before tax. Kintsugi and Crest
mugs remain enabled on the existing supplier; Statue mug remains disabled.
Do not change PrintKK's shipping or switch suppliers until Dreamship has
passed live credential, no-cost fulfillment, artwork and billing checks.
Dreamship has no saved payment method, no balance, and Automatic Billing
Off. The correct Cloudflare sign-in was declined and creation of a
persistent Dreamship API credential was blocked because encrypted
credential storage was not available. No secret or Dreamship order created.

## Safe path to completion

1. Authorized owner supplies a valid billing method and enables Automatic
   Billing in Dreamship settings. No deposit or chargeable order requested
   during this stage.
2. Create API key in authorized Dreamship dashboard and store only as the
   encrypted Cloudflare secret DREAMSHIP_API_KEY in a QA-only environment.
   Use the catalog and estimate endpoints to verify exact account prices.
3. Retrieve approved production artwork, verify templates, resolution,
   coverage and visual previews. Map each approved collection/color/size.
   Keep all-over and personalized collections unchanged; personalized art
   requires a separate private, authorized per-order artwork pipeline.
4. Exercise actual Stripe sandbox Checkout and verify paid session using
   the existing commerce verifier. Call the isolated adapter with trusted
   catalog lines, never client-supplied artwork; the only order creation
   method hardcodes test_order:true and sends synthetic recipient details.
   Confirm test-order ID, mock tracking, signed webhook and order progression.
   These tests cannot prove any real supplier billing or actual shipping.
5. Before a production change, implement provider-specific durable
   reservation, verified account quote, refund/dispute brake, strict
   idempotency/reconciliation and webhook handling. Dreamship bills an
   accepted order automatically after submission; do not reuse PrintKK's
   separate payExistingOrder logic or its wallet funding/reservations.
   Reject unsupported mixed-provider carts before payment unless an approved
   multi-provider quote/dispatch design is in place. No production caller
   exists in this QA adapter. Keep Dreamship off until all checks pass.

## Local verification

`node --test merchandise/dreamship-qa.test.mjs` passed ten tests using
mock API and Stripe fixtures, including actual existing Stripe verifyPaid
logic against synthetic Stripe responses. No network order has been sent.
Live Stripe payment, Dreamship authentication and fulfilled tracking have
not yet been tested.

Sources: https://dreamship.com/solutions/api,
https://docs.dreamship.com/reference/estimateorder,
https://docs.dreamship.com/reference/createorder,
https://help.dreamship.com/payments, authenticated Dreamship catalog
items 718 and 823 and billing/API settings.
