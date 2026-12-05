# Final shopping repairs — implementation and verification

Reviewed December 4, 2026, US Eastern. **Browsing/cart repairs published; the full request remains partially blocked.** No paid order, sample order or live fulfillment was initiated.

## Published changes

- All five completed book pages use the existing Modern Noir styling with cover/title/author/genre, description, clearly labeled free prologue, editions, then delivery/access. Red Bottoms retains its mature-content notice beside the description. The no-refund disclosure appears with purchasing details and in the paperback cart; support policy links remain accessible.
- Standardized unavailable checkout wording to Coming soon. Prices and Lulu product identifiers are preserved. Paperback collection cards consistently show the existing prices.
- Renamed Review bag to Saved designs. Saving is explicitly a local preference, not an order or stock reservation. Paperback checkout and saved merchandise selections are explicitly separate. Empty paperback carts no longer show a checkout link.
- Corrected singular production-day copy, kept optional plain-language finish comparisons, and explained that colors/sizes vary by garment and finish.
- Corrected a real frontend/backend palette mismatch. The deployed merchandise service previously expected Navy and Forest Green while the website offered newer colors. Website and server now validate the same approved palette. White was added to custom printed backgrounds. Retired Navy/camouflage choices cannot be saved or quoted as approved selections.
- Removed the default artwork rectangle as the purported garment preview. Garment pages now show the exact supplier's garment reference photo separately from the unchanged approved collection artwork. Native color selection changes the supplier reference where a corresponding reference exists. Printed-background concepts are separately labeled. These are **not finished collection mockups** and do not satisfy the requested artwork-on-garment proof requirement.
- Kept the approved covers/artwork, slogan, one homepage featured release, merchandise-only statue entry point, company email, existing prices, purchaser protections, and tax settings.

## Verified buying paths and limits

| Journey | Evidence and result |
| --- | --- |
| All completed book pages | Live HTTP checks confirmed description → free preview → editions → delivery ordering and the matching paperback button for all five titles. |
| Free preview | Opened Red Bottoms' reading disclosure in the live browser; public audio controls and existing audio sources are preserved. This was not a new full-audio quality review. |
| Multi-title paperback cart | Actual Lulu checkout displayed Red Bottoms ×2 and Persephone ×1 at $50.97 before shipping/tax. Quantity changes, persistence, subtotal and the single multi-item handoff were checked. |
| Every completed paperback | Added the other three books using their page buttons. Lulu independently displayed all five correct titles, quantities and prices: When I Was Light $14.99; The House, A Preacher's Promise, Red Bottoms and Persephone $16.99 each. One of each totaled $82.95 before shipping/tax. Stopped before shipping/payment; original cart restored. No purchase or printing was tested. |
| Garment selections | Browser selected sublimation / Purple / L, saved it, and the live server accepted its $17.99 proposed quote. DTF / Purple was rejected. Saved design was removed after testing. |
| Phone layout | Loaded live book, garment and cart pages in 390px browser frames (375px content plus scrollbar). All three had scrollWidth equal to clientWidth. Tested Menu, Add to Cart, White / XL garment selectors, Save design, and removing the test cart/design selections. This is responsive browser testing, not a physical-device test. |
| Payment/access safeguards | 30 automated tests passed: exact server prices, invalid color/finish/quantity rejection, sandbox-only Stripe behavior, webhook signature checks, duplicate-event handling, paid-taxed purchaser access, ebook/audio separation and refund revocation. Tests use fixtures; they are not a newly completed Stripe browser payment. |
| Unauthorized ebook access | Live download route returned HTTP 403 without purchaser access. |
| Production safety | Live merchandise health reports salesEnabled=false, productionEnabled=false and fulfillmentReady=false. No supplier order-writing path exists in the current service. |
| Cleanup | Temporary phone-layout harness was removed after testing; its URL returns HTTP 404. |

## Current PrintKK color/finish findings

Official product pages were re-read. Existing 64-bit variant IDs remain strings. Inactive supplier options were not enabled.

| Garment / finish | Approved options currently exposed | Supplier limitation |
| --- | --- | --- |
| CJVMJK cotton tee / DTF | Black, White | Royal Blue, Dark Gray and Apricot appear in page data with inactive status 4; they are not selectable. |
| WJMK4 cotton tee / DTG | Black, White | Navy Blue is inactive. Active grays are outside the requested palette. |
| N9Y1T tee / sublimation | Black, White, Burgundy, Ivory, Yellow, Pink, Red, Blue, Purple printed-background concepts | Custom background, not a solid-colored cotton blank. Manufacturing snapshot $4.70; existing proposed retail $17.99. Shipping and proof still required. |
| NHQCGP hoodie / DTF | Black, White | Other requested solid colors not verified on this product. |
| 40N8V1 hoodie / sublimation | Black, White | This is partial front/back printing, not all-over. Supplier Navy Blue is not relabeled Blue. |
| P33G7K sweatshirt / sublimation | Full approved printed-background palette | All-over polyester garment. Manufacturing snapshot $7.96; existing proposed retail $32.99. Shipping and proof still required. |

No alternate garment was silently substituted and no price was raised. Supplier reference URLs are recorded in merchandise/supplier-references.mjs. They are stock reference images with supplier sample prints, not supplier-generated Kintsugi Aurelius proofs. Collection listing illustrations remain explicitly Design concept.

## Remaining blockers, exact causes and next actions

1. **Accurate collection mockups and production files are incomplete.** Recorded products have placementVerified=false and artworkApprovedForProduction=false. Design specification codes remain null, and the quote returns imageId=null and approved=false. Existing artwork layers are documented as website previews, not certified native print masters. Next: prepare native artwork against the actual print templates, verify lettering/resolution/bleed/placement and panel coverage, create the supplier designs, obtain their generated proofs, and bind each accepted selection to its actual designSpecificationCode. The current reference-photo change is an honest interim presentation, not completion of the mockup repair.
2. **Merchandise payment-to-fulfillment cannot yet work.** Destination shipping quotes are missing, the deployed service has no live Stripe API key binding and no order-writing implementation. Existing API code intentionally returns purchasable=false and orderPayload=null. Owner launch authorization is already recorded and is not the blocker. Next: finish production mappings and shipping quotes, configure the required live payment credential, verify current order access, and implement/test idempotent payment-to-order dispatch without ordering or paying for production during QA.
3. **Digital checkout remains unavailable.** Live /health returned mode=live, salesEnabled=false, taxReady=false, checkoutReady=false. All six existing catalog SKUs for The House and When I Was Light return available=false and url=null. The other three completed books are not in this digital service catalog. Current source requires a verified live Maryland Stripe registration and configured checkout links; prior status records that registration is pending and links are not created. This session did not establish new state approval or change tax settings. Next: verify actual approval before configuring the live registration, verify the required prices/links and delivery objects, finish catalog mappings for the remaining books, and complete a real isolated sandbox purchase/access test before enabling sales. Do not infer approval from Stripe Tax Settings being active.

Digital access tests establish the access-control behavior in fixtures, not live payment or full-book content certification. No digital or merchandise purchase path is reported as working end to end.
