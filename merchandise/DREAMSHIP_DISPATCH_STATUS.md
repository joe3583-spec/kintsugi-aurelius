# Dreamship mug dispatch — January 2, 2027

Production and checkout deliberately disabled. No additional deposit, real customer charge, paid supplier test, or duplicate Dreamship test order was made. Preserve the existing Dreamship order 472327721.

The two saved mug designs are mapped to 46478761 and 46478762 at $15.99 each; $5.19 per-unit shipping and $11.48 per-unit landed-cost ceiling are based on the previously verified sample. Do not activate until shipping is verified for all supported destinations, funding is authorized and available, merchandise tax configuration is verified, the automatic sandbox webhook path is exercised against the supplier, and customer notification delivery is connected and verified. Notification outbox is durable and deduplicated, but not an email sender. No actual tracking or production has been observed for this new path.

The existing signed Stripe endpoint is reused; live events require Stripe session, line-item and payment-intent verification, a new Dreamship-only funding reservation, a fresh supplier cost estimate, duplicate reference lookup, daily cap, and atomic claim. Ambiguous submissions freeze for reconciliation; do not retry them blindly. Dreamship-signed tracking updates retrieve the current supplier order and queue deduplicated notification work. Old PrintKK routes stay inactive. All flags below must be explicitly verified before launch; missing flags fail closed.

- `MERCH_DREAMSHIP_CHECKOUT_ENABLED`
- `MERCH_DREAMSHIP_FULFILLMENT_ENABLED`
- `MERCH_DREAMSHIP_FUNDING_AUTHORIZED`
- `MERCH_DREAMSHIP_SHIPPING_VERIFIED`
- `MERCH_DREAMSHIP_TAX_VERIFIED`
- `MERCH_DREAMSHIP_NOTIFICATIONS_VERIFIED`
- `MERCH_DREAMSHIP_TAX_CODE` (verified applicable Stripe product tax code)
- `MERCH_DREAMSHIP_DAILY_CAP_CENTS` (authorized positive budget)

Migration `dreamship-schema.sql` starts the separate funding budget at zero without modifying the old supplier ledger. Review real `estimate`/order responses before enabling: adapter requires an exact `total_cost` USD value and expected supplier-saved variant IDs. No supplier credentials or customer data belong in source control. Existing storefront launch controls remain unchanged, and apparel/personalized production is unavailable pending mappings and quality proof.

Test: `node --test merchandise/dreamship-commerce.test.mjs merchandise/commerce.test.mjs merchandise/dreamship-client.test.mjs` uses mocked Stripe and Dreamship calls plus local SQLite. It does not establish actual live payment, supplier funding, shipment, or email delivery.
